"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import type { BillRow, InvoiceRow } from "@/lib/csvImport";

export async function addInvoice(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();

  const jobId = String(formData.get("job_id"));
  const { data: job } = await supabase.from("jobs").select("client_id").eq("id", jobId).maybeSingle();

  const subtotal = Number(formData.get("subtotal") || 0);
  const hst = Number(formData.get("hst_amount") || 0);

  const { error } = await supabase.from("invoices").insert({
    company_id: user.profile.company_id,
    job_id: jobId,
    client_id: job?.client_id ?? null,
    invoice_number: String(formData.get("invoice_number")),
    subtotal,
    hst_amount: hst,
    total_amount: subtotal + hst,
    holdback_amount: Number(formData.get("holdback_amount") || 0),
    issued_at: String(formData.get("issued_at") || new Date().toISOString().slice(0, 10)),
    due_at: String(formData.get("due_at") || "") || null,
    status: "sent",
  });
  if (error) throw new Error(error.message);
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/cashflow");
}

export async function markInvoicePaid(invoiceId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("invoices")
    .update({ status: "paid", paid_at: new Date().toISOString().slice(0, 10) })
    .eq("id", invoiceId);
  if (error) throw new Error(error.message);
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/cashflow");
}

export async function addBill(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();

  const jobId = String(formData.get("job_id") || "") || null;

  const { data: created, error } = await supabase.from("bills").insert({
    company_id: user.profile.company_id,
    job_id: jobId,
    vendor_name: String(formData.get("vendor_name")),
    description: String(formData.get("description") || "") || null,
    amount: Number(formData.get("amount") || 0),
    due_date: String(formData.get("due_date") || "") || null,
    status: "unpaid",
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/cashflow");
  return created.id as string;
}

export async function markBillPaid(billId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("bills")
    .update({ status: "paid", paid_at: new Date().toISOString().slice(0, 10) })
    .eq("id", billId);
  if (error) throw new Error(error.message);
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  revalidatePath("/cashflow");
}

// Tie a bill to the job it was spent on (or back to company overhead with null). This only changes
// job margin; the cash forecast already counts every unpaid bill regardless of job.
export async function codeBillToJob(billId: string, jobId: string | null) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();
  const { error } = await supabase.from("bills").update({ job_id: jobId }).eq("id", billId);
  if (error) throw new Error(error.message);
  revalidatePath("/finance");
  revalidatePath("/jobs");
}

// ---- Spreadsheet import (CSV) and bill receipts ----

const clip = (s: unknown, n: number) => String(s ?? "").trim().slice(0, n);
const okDate = (s: unknown) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
const okMoney = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n * 100) / 100 : null);
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const MAX_ROWS = 1000;

async function ownerOrPm() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (user.profile.role !== "owner" && user.profile.role !== "pm") throw new Error("Only the owner or a PM can import.");
  return user;
}

export interface ImportResult {
  added: number;
  skipped: number; // already in the app
  rejected: string[]; // rows that could not be placed, with why
  noJob: string[]; // bills saved as company overhead because the job was not found
}

// Bills from a spreadsheet. Rows already in the app (same vendor, amount and due date) are skipped,
// so loading the same file twice does nothing. A job that cannot be matched leaves the bill as overhead.
export async function importBills(rows: BillRow[]): Promise<ImportResult> {
  const user = await ownerOrPm();
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Nothing to import.");
  if (rows.length > MAX_ROWS) throw new Error(`Import at most ${MAX_ROWS} rows at a time.`);
  const supabase = await createClient();
  const [{ data: jobs }, { data: existing }] = await Promise.all([
    supabase.from("jobs").select("id, job_number, name"),
    supabase.from("bills").select("vendor_name, amount, due_date"),
  ]);
  const jobBy = new Map<string, string>();
  for (const j of (jobs ?? []) as { id: string; job_number: string; name: string }[]) {
    jobBy.set(key(j.job_number), j.id);
    if (!jobBy.has(key(j.name))) jobBy.set(key(j.name), j.id);
  }
  const have = new Set(((existing ?? []) as { vendor_name: string; amount: number; due_date: string | null }[]).map((b) => `${key(b.vendor_name)}|${Number(b.amount).toFixed(2)}|${b.due_date ?? ""}`));

  const out: ImportResult = { added: 0, skipped: 0, rejected: [], noJob: [] };
  const insert: Record<string, unknown>[] = [];
  rows.forEach((r, i) => {
    const amount = okMoney(r.amount);
    const vendor = clip(r.vendor, 200);
    if (!vendor || amount === null || amount <= 0) return void out.rejected.push(`Row ${i + 1}: needs a vendor and an amount`);
    const due = okDate(r.due_date);
    if (have.has(`${key(vendor)}|${amount.toFixed(2)}|${due ?? ""}`)) return void out.skipped++;
    const jobName = clip(r.job, 200);
    const jobId = jobName ? jobBy.get(key(jobName)) ?? null : null;
    if (jobName && !jobId && !out.noJob.includes(jobName)) out.noJob.push(jobName);
    const paid = Boolean(r.paid);
    insert.push({
      company_id: user.profile.company_id,
      job_id: jobId,
      vendor_name: vendor,
      description: clip(r.description, 500) || null,
      amount,
      due_date: due,
      status: paid ? "paid" : "unpaid",
      paid_at: paid ? okDate(r.paid_at) ?? due ?? new Date().toISOString().slice(0, 10) : null,
    });
  });
  for (let i = 0; i < insert.length; i += 200) {
    const { error } = await supabase.from("bills").insert(insert.slice(i, i + 200));
    if (error) throw new Error(`Saved ${out.added} bills, then stopped: ${error.message}`);
    out.added += Math.min(200, insert.length - i);
  }
  for (const p of ["/finance", "/dashboard", "/cashflow", "/jobs"]) revalidatePath(p);
  return out;
}

// Invoices from a spreadsheet. Every invoice must name a job that exists; invoice numbers already in the app are skipped.
export async function importInvoices(rows: InvoiceRow[]): Promise<ImportResult> {
  const user = await ownerOrPm();
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Nothing to import.");
  if (rows.length > MAX_ROWS) throw new Error(`Import at most ${MAX_ROWS} rows at a time.`);
  const supabase = await createClient();
  const [{ data: jobs }, { data: existing }] = await Promise.all([
    supabase.from("jobs").select("id, job_number, name, client_id"),
    supabase.from("invoices").select("invoice_number"),
  ]);
  const jobBy = new Map<string, { id: string; client_id: string | null }>();
  for (const j of (jobs ?? []) as { id: string; job_number: string; name: string; client_id: string | null }[]) {
    jobBy.set(key(j.job_number), j);
    if (!jobBy.has(key(j.name))) jobBy.set(key(j.name), j);
  }
  const have = new Set(((existing ?? []) as { invoice_number: string }[]).map((i) => i.invoice_number.trim().toLowerCase()));
  const seen = new Set<string>();
  const today = new Date().toISOString().slice(0, 10);

  const out: ImportResult = { added: 0, skipped: 0, rejected: [], noJob: [] };
  const insert: Record<string, unknown>[] = [];
  rows.forEach((r, i) => {
    const number = clip(r.invoice_number, 100);
    const sub = okMoney(r.subtotal);
    const hst = okMoney(r.hst_amount) ?? 0;
    const issued = okDate(r.issued_at);
    if (!number || sub === null || sub <= 0 || !issued) return void out.rejected.push(`Row ${i + 1}: needs an invoice number, an amount and an issue date`);
    const nk = number.toLowerCase();
    if (have.has(nk) || seen.has(nk)) return void out.skipped++;
    const job = jobBy.get(key(clip(r.job, 200)));
    if (!job) return void out.rejected.push(`${number}: job "${clip(r.job, 60)}" not found`);
    seen.add(nk);
    const due = okDate(r.due_at);
    const paid = Boolean(r.paid);
    insert.push({
      company_id: user.profile.company_id,
      job_id: job.id,
      client_id: job.client_id,
      invoice_number: number,
      subtotal: sub,
      hst_amount: hst,
      total_amount: Math.round((sub + hst) * 100) / 100,
      holdback_amount: okMoney(r.holdback_amount) ?? 0,
      issued_at: issued,
      due_at: due,
      paid_at: paid ? okDate(r.paid_at) ?? due ?? today : null,
      status: paid ? "paid" : due && due < today ? "overdue" : "sent",
    });
  });
  for (let i = 0; i < insert.length; i += 200) {
    const { error } = await supabase.from("invoices").insert(insert.slice(i, i + 200));
    if (error) throw new Error(`Saved ${out.added} invoices, then stopped: ${error.message}`);
    out.added += Math.min(200, insert.length - i);
  }
  for (const p of ["/finance", "/dashboard", "/cashflow", "/jobs"]) revalidatePath(p);
  return out;
}

// Points a bill at the receipt file the browser just uploaded to the private bill-receipts bucket.
export async function setBillReceipt(billId: string, path: string) {
  const user = await ownerOrPm();
  if (!path.startsWith(`${user.profile.company_id}/`)) throw new Error("Bad receipt path");
  const supabase = await createClient();
  const { error } = await supabase.from("bills").update({ receipt_path: path }).eq("id", billId);
  if (error) throw new Error(/receipt_path|schema cache/i.test(error.message) ? "Receipts are not switched on yet: run migration 0032_bill_receipts.sql in Supabase." : error.message);
  revalidatePath("/finance");
}

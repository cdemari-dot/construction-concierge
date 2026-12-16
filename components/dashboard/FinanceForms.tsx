"use client";

import { useRef, useState, useTransition } from "react";
import { addBill, addInvoice, markBillPaid, markInvoicePaid, setBillReceipt } from "@/app/(owner)/finance/actions";
import { createClient } from "@/lib/supabase/client";
import { toJpeg } from "@/lib/toJpeg";
import type { Job } from "@/lib/types/database";

const inputStyle: React.CSSProperties = {
  background: "var(--panel)",
  border: "1px solid var(--line2)",
  borderRadius: 10,
  color: "var(--text)",
  padding: "9px 10px",
  fontSize: 13.5,
  width: "100%",
};

export function AddInvoiceForm({ jobs }: { jobs: Job[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      ref={formRef}
      className="cc-card"
      style={{ display: "grid", gap: 8 }}
      action={(formData) =>
        startTransition(async () => {
          await addInvoice(formData);
          formRef.current?.reset();
        })
      }
    >
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--mute)" }}>
        New invoice (AR)
      </h3>
      <select name="job_id" required style={inputStyle} defaultValue="">
        <option value="" disabled>
          Job
        </option>
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.job_number} · {j.name}
          </option>
        ))}
      </select>
      <input name="invoice_number" placeholder="Invoice # (e.g. INV-1001)" required style={inputStyle} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <input name="subtotal" type="number" step="0.01" placeholder="Subtotal" required style={inputStyle} />
        <input name="hst_amount" type="number" step="0.01" placeholder="HST" style={inputStyle} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <input name="holdback_amount" type="number" step="0.01" placeholder="Holdback" style={inputStyle} />
        <input name="due_at" type="date" style={inputStyle} />
      </div>
      <button className="cc-btn lime sm" type="submit" disabled={pending} style={{ justifySelf: "start" }}>
        {pending ? "Adding…" : "Add invoice"}
      </button>
    </form>
  );
}

type Read = { bill: { vendor_name: string; description: string; amount: number | null; due_date: string | null; bill_number: string; job_hint: string; already_paid: boolean; notes: string }; companyId: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// A job number or name printed on the bill (a PO, a site) that matches one of ours.
function matchJob(hint: string, jobs: Job[]): string {
  const h = norm(hint);
  if (h.length < 3) return "";
  return jobs.find((j) => norm(j.job_number).length >= 3 && h.includes(norm(j.job_number)))?.id ?? jobs.find((j) => norm(j.name).length >= 5 && h.includes(norm(j.name)))?.id ?? "";
}

export function AddBillForm({ jobs }: { jobs: Job[] }) {
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const [vendor, setVendor] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [jobId, setJobId] = useState("");
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The file the form was filled from; it is attached to the bill as its receipt when the bill is added.
  const [source, setSource] = useState<{ file: Blob; ext: string; companyId: string } | null>(null);

  const clear = () => {
    setVendor(""); setDescription(""); setAmount(""); setDue(""); setJobId(""); setSource(null); setNote(null); setProblem(null);
  };

  async function readFile(f: File | undefined) {
    if (!f) return;
    setProblem(null);
    setNote(null);
    setReading(true);
    try {
      const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      const body = isPdf ? f : await toJpeg(f);
      const fd = new FormData();
      fd.append("file", new File([body], isPdf ? "bill.pdf" : "bill.jpg", { type: isPdf ? "application/pdf" : "image/jpeg" }));
      const res = await fetch("/api/read-bill", { method: "POST", body: fd });
      const out = (await res.json().catch(() => ({}))) as Partial<Read> & { error?: string };
      if (!res.ok || !out.bill) {
        setProblem(out.error === "not_configured" ? "Reading bills is not switched on yet. Enter this one by hand." : out.error ?? `Could not read that file (error ${res.status}). Enter it by hand.`);
        return;
      }
      const b = out.bill;
      setVendor(b.vendor_name);
      setDescription([b.bill_number && `Inv ${b.bill_number}`, b.description].filter(Boolean).join(" · "));
      setAmount(b.amount != null ? String(b.amount) : "");
      setDue(b.due_date ?? "");
      setJobId(matchJob(b.job_hint, jobs));
      setSource({ file: body, ext: isPdf ? "pdf" : "jpg", companyId: out.companyId as string });
      setNote(
        ["Read from the file. Check every box before adding.", b.job_hint && `Job on the bill: ${b.job_hint}.`, b.already_paid && "The bill looks already paid.", b.notes].filter(Boolean).join(" "),
      );
    } catch {
      setProblem("Could not read that file. Enter it by hand.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <form
      className="cc-card"
      style={{ display: "grid", gap: 8 }}
      action={(formData) =>
        startTransition(async () => {
          setProblem(null);
          try {
            const billId = await addBill(formData);
            if (source) {
              try {
                const path = `${source.companyId}/${billId}/${Date.now()}.${source.ext}`;
                const up = await createClient().storage.from("bill-receipts").upload(path, source.file, { contentType: source.ext === "pdf" ? "application/pdf" : "image/jpeg" });
                if (up.error) throw new Error(up.error.message);
                await setBillReceipt(billId, path);
              } catch {
                setNote("Bill added. The file could not be attached as a receipt yet; use Attach receipt on the bill.");
                setVendor(""); setDescription(""); setAmount(""); setDue(""); setJobId(""); setSource(null);
                return;
              }
            }
            clear();
          } catch (e) {
            setProblem(e instanceof Error ? e.message : "Could not add the bill");
          }
        })
      }
    >
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--mute)" }}>New bill (AP)</h3>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="cc-btn ghost sm" disabled={reading} onClick={() => fileRef.current?.click()}>
          {reading ? "Reading the bill…" : "Read a bill from a PDF or photo"}
        </button>
        <span style={{ color: "var(--mute)", fontSize: 11.5 }}>Fills the boxes below. You check it, then add.</span>
        <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={(e) => readFile(e.target.files?.[0])} />
      </div>
      {note && <div style={{ fontSize: 12, color: "var(--amber)" }}>{note}</div>}
      {problem && <div style={{ fontSize: 12, color: "var(--red)" }}>{problem}</div>}
      <input name="vendor_name" placeholder="Vendor" required style={inputStyle} value={vendor} onChange={(e) => setVendor(e.target.value)} />
      <input name="description" placeholder="Description (optional)" style={inputStyle} value={description} onChange={(e) => setDescription(e.target.value)} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <input name="amount" type="number" step="0.01" placeholder="Amount" required style={inputStyle} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input name="due_date" type="date" style={inputStyle} value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      <select name="job_id" style={inputStyle} value={jobId} onChange={(e) => setJobId(e.target.value)}>
        <option value="">Company overhead (no job)</option>
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.job_number} · {j.name}
          </option>
        ))}
      </select>
      <button className="cc-btn lime sm" type="submit" disabled={pending || reading} style={{ justifySelf: "start" }}>
        {pending ? "Adding…" : "Add bill"}
      </button>
    </form>
  );
}

export function MarkInvoicePaidButton({ invoiceId }: { invoiceId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button className="cc-btn ghost sm" disabled={pending} onClick={() => startTransition(() => markInvoicePaid(invoiceId))} type="button">
      Mark paid
    </button>
  );
}

export function MarkBillPaidButton({ billId }: { billId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button className="cc-btn ghost sm" disabled={pending} onClick={() => startTransition(() => markBillPaid(billId))} type="button">
      Mark paid
    </button>
  );
}

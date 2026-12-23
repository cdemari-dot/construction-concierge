import "server-only";
import { rgb } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildForecast, firstNegativeWeek } from "@/lib/cashflow/forecast";
import { coBrand, loadDocSettings } from "@/lib/docSettings";
import { loadCcMark } from "@/lib/pdf/ccLogo";
import { renderFieldReportPdf, type ReportBlock } from "@/lib/pdf/report";
import { download } from "@/lib/pdf/storage";
import { cad } from "@/lib/pdf/text";
import { personLabel } from "@/lib/employeeNumber";
import type { Bill, CashFlowAssumptions, CompanyCashPosition, Invoice, Job, WhoIsClockedIn } from "@/lib/types/database";

const TZ = "America/Toronto";
const GREEN = rgb(0.122, 0.639, 0.353);

const longDay = (ymd: string) =>
  new Date(`${ymd.slice(0, 10)}T12:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });

const shortDay = (iso: string) =>
  new Date(iso.includes("T") ? iso : `${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    timeZone: "America/Toronto",
  });

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: TZ });

// Co-branded snapshot of the Command dashboard. Same letterhead as field reports.
export async function buildDashboardPdf(supabase: SupabaseClient, companyId: string) {
  const [
    { data: company },
    settings,
    ccLogo,
    { data: cashRow },
    { data: jobs },
    { data: invoiceRows },
    { data: billRows },
    { data: assumptionRow },
    { data: clockedIn },
    { data: bidRows },
    { data: incidentRows },
    { data: logRows },
    { data: extraRows },
    { data: tmRows },
  ] = await Promise.all([
    supabase.from("companies").select("name, logo_path").eq("id", companyId).maybeSingle(),
    loadDocSettings(supabase, companyId),
    loadCcMark(),
    supabase.from("company_cash_position").select("*").maybeSingle(),
    supabase.from("jobs").select("job_number, name, status, contract_value, percent_complete").order("job_number"),
    supabase.from("invoices").select("total_amount, paid_at, due_at, status"),
    supabase.from("bills").select("amount, due_date, status").eq("status", "unpaid"),
    supabase.from("cash_flow_assumptions").select("*").maybeSingle(),
    supabase.from("who_is_clocked_in").select("worker_name, worker_employee_number, job_name, clock_in_at, geofence_ok").order("clock_in_at", { ascending: false }),
    supabase.from("bids").select("value, stage").in("stage", ["lead", "estimating", "submitted"]),
    supabase.from("incident_reports").select("incident_type, occurred_at").order("occurred_at", { ascending: false }).limit(8),
    supabase.from("daily_logs").select("log_date, work_performed").order("log_date", { ascending: false }).limit(8),
    supabase.from("extras").select("description, created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("tm_tickets").select("super_name, ticket_date, status, hours").in("status", ["signed", "sent_to_gc"]).order("signed_at", { ascending: true }),
  ]);

  const co = company as { name: string; logo_path?: string | null } | null;
  const companyLogo = await download(supabase, "company-logos", co?.logo_path);
  const cash = cashRow as CompanyCashPosition | null;
  const jobList = (jobs ?? []) as Pick<Job, "job_number" | "name" | "status" | "contract_value" | "percent_complete">[];
  const invoices = (invoiceRows ?? []) as Pick<Invoice, "total_amount" | "paid_at" | "due_at" | "status">[];
  const unpaidBills = (billRows ?? []) as Pick<Bill, "amount" | "due_date" | "status">[];
  const assumptions = assumptionRow as CashFlowAssumptions | null;
  const crew = (clockedIn ?? []) as Pick<WhoIsClockedIn, "worker_name" | "worker_employee_number" | "job_name" | "clock_in_at" | "geofence_ok">[];
  const openBids = (bidRows ?? []) as { value: number; stage: string }[];
  const pipeline = openBids.reduce((sum, b) => sum + Number(b.value), 0);
  const active = jobList.filter((j) => j.status === "active");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });

  let runway = "Not enough cash settings to forecast.";
  if (assumptions) {
    const week = firstNegativeWeek(buildForecast(cash?.bank_balance ?? 0, invoices as Invoice[], unpaidBills as Bill[], assumptions));
    runway = week == null ? "Cash stays positive for all 13 weeks." : `Cash goes negative in week ${week + 1}.`;
  }

  const blocks: ReportBlock[] = [
    { type: "section", title: "Cash" },
    { type: "row", label: "Cash on hand", value: cash?.bank_balance != null ? cad(Number(cash.bank_balance)) : "No snapshot yet" },
    { type: "row", label: "As of", value: cash?.as_of_date ? longDay(cash.as_of_date) : "—" },
    { type: "row", label: "Open AR", value: cad(Number(cash?.open_ar ?? 0)) },
    { type: "row", label: "Open AP", value: cad(Number(cash?.open_ap ?? 0)) },
    { type: "row", label: "Bid pipeline", value: `${cad(pipeline)} · ${openBids.length} open` },
    { type: "row", label: "Active jobs", value: String(active.length) },
    { type: "row", label: "13-week runway", value: runway },
    { type: "section", title: "Jobs" },
  ];

  if (jobList.length === 0) blocks.push({ type: "prose", text: "No jobs yet." });
  for (const j of jobList) {
    blocks.push({
      type: "row",
      label: j.job_number,
      value: `${j.name} · ${j.status} · ${cad(Number(j.contract_value))} · ${j.percent_complete}%`,
    });
  }

  blocks.push({ type: "section", title: "Clocked in now" });
  if (crew.length === 0) blocks.push({ type: "prose", text: "Nobody is clocked in." });
  for (const c of crew) {
    const flag = c.geofence_ok === false ? " · off geofence" : c.geofence_ok == null ? " · location not checked" : "";
    blocks.push({ type: "row", label: personLabel({ full_name: c.worker_name, employee_number: c.worker_employee_number }), value: `${c.job_name} · in at ${clock(c.clock_in_at)}${flag}` });
  }

  const incidents = (incidentRows ?? []) as { incident_type: string; occurred_at: string }[];
  const logs = (logRows ?? []) as { log_date: string; work_performed: string | null }[];
  const extras = (extraRows ?? []) as { description: string; created_at: string }[];
  const tickets = (tmRows ?? []) as { super_name: string; ticket_date: string; status: string; hours: number }[];

  blocks.push({ type: "section", title: "Field reports" });
  if (incidents.length + logs.length + extras.length + tickets.length === 0) {
    blocks.push({ type: "prose", text: "No field reports yet." });
  }
  for (const r of incidents) blocks.push({ type: "row", label: "Incident", value: `${shortDay(r.occurred_at)} · ${r.incident_type}` });
  for (const r of logs) blocks.push({ type: "row", label: "Daily log", value: `${shortDay(r.log_date)} · ${(r.work_performed || "No work noted.").replace(/\s+/g, " ")}` });
  for (const r of extras) blocks.push({ type: "row", label: "Extra", value: `${shortDay(r.created_at)} · ${r.description.replace(/\s+/g, " ")}` });
  for (const r of tickets) {
    blocks.push({
      type: "row",
      label: "T&M",
      value: `${r.super_name} · ${shortDay(r.ticket_date)} · ${Number(r.hours)} h · ${String(r.status).replaceAll("_", " ")}`,
    });
  }

  return renderFieldReportPdf({
    companyName: co?.name,
    companyLogo,
    ccLogo,
    contact: settings.contact,
    docTitle: "Command",
    docSubtitle: longDay(today),
    filename: `Command-${today}.pdf`,
    pdfTitle: `Command ${today}`,
    blocks,
    footer: `${coBrand(co?.name)}  ·  Command`,
    accent: GREEN,
  });
}

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedValue } from "@/components/ui/AnimatedValue";
import { Tag } from "@/components/ui/Tag";
import { Dial } from "@/components/charts/Dial";
import { ExportPdfLink } from "@/components/dashboard/ExportPdfLink";
import { ReportButton } from "@/components/dashboard/ReportButton";
import { setTmStatus } from "@/app/(owner)/field-reports/actions";
import { buildForecast, firstNegativeWeek } from "@/lib/cashflow/forecast";
import { fmt, fmtTime } from "@/lib/format";
import { personLabel } from "@/lib/employeeNumber";
import type { Bid, Bill, CashFlowAssumptions, CompanyCashPosition, DailyLog, Extra, IncidentReport, Invoice, Job, Profile, TmTicket, WhoIsClockedIn } from "@/lib/types/database";

export default async function DashboardPage() {
  if (!isSupabaseConfigured) {
    return (
      <div>
        <h1 className="display" style={{ fontSize: 22, marginBottom: 4 }}>
          Command
        </h1>
        <SetupBanner />
      </div>
    );
  }

  const supabase = await createClient();

  const [{ data: clockedIn }, { data: cashRows }, { data: jobs }, { data: invoiceRows }, { data: billRows }, { data: assumptionRow }, { data: crewRows }, { data: tmRows }, { data: bidRows }, { data: incidentRows }, { data: logRows }, { data: extraRows }, { data: recentTmRows }] = await Promise.all([
    supabase.from("who_is_clocked_in").select("*").order("clock_in_at", { ascending: false }),
    supabase.from("company_cash_position").select("*").maybeSingle(),
    supabase.from("jobs").select("*").order("created_at", { ascending: false }),
    supabase.from("invoices").select("*"),
    supabase.from("bills").select("*").eq("status", "unpaid"),
    supabase.from("cash_flow_assumptions").select("*").maybeSingle(),
    supabase.from("profiles").select("id").in("role", ["foreman", "worker"]).eq("status", "active"),
    // Signed by the GC super but not billed yet.
    supabase.from("tm_tickets").select("*").in("status", ["signed", "sent_to_gc"]).order("signed_at", { ascending: true }),
    // Open bids (the table may not exist yet on an older database, so a failure is just "no bids").
    supabase.from("bids").select("*").in("stage", ["lead", "estimating", "submitted"]),
    supabase.from("incident_reports").select("id, job_id, incident_type, occurred_at").order("occurred_at", { ascending: false }).limit(4),
    supabase.from("daily_logs").select("id, job_id, log_date, work_performed").order("log_date", { ascending: false }).limit(200),
    supabase.from("extras").select("id, job_id, description, created_at").order("created_at", { ascending: false }).limit(4),
    supabase.from("tm_tickets").select("id, job_id, super_name, ticket_date, created_at").order("created_at", { ascending: false }).limit(4),
  ]);

  const cash = cashRows as CompanyCashPosition | null;
  const crew = (clockedIn ?? []) as WhoIsClockedIn[];
  const jobList = (jobs ?? []) as Job[];
  const tmToBill = (tmRows ?? []) as TmTicket[];
  const openBids = (bidRows ?? []) as Bid[];
  const pipelineValue = openBids.reduce((sum, b) => sum + Number(b.value), 0);
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const followUpsDue = openBids.filter((b) => b.follow_up_on && b.follow_up_on <= todayStr);
  const jobLabel = new Map(jobList.map((j) => [j.id, `${j.job_number} ${j.name}`]));
  const dayLabel = (iso: string) =>
    new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });
  const stamp = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });
  const clip = (s: string, n = 72) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const savedLogs = (logRows ?? []) as Pick<DailyLog, "id" | "job_id" | "log_date" | "work_performed">[];
  const latestLogByJob = new Map<string, string>();
  for (const r of savedLogs) if (!latestLogByJob.has(r.job_id)) latestLogByJob.set(r.job_id, r.id);
  const recentReports = [
    ...((incidentRows ?? []) as Pick<IncidentReport, "id" | "job_id" | "incident_type" | "occurred_at">[]).map((r) => ({
      id: r.id,
      sort: r.occurred_at,
      kind: "Incident",
      title: r.incident_type,
      when: stamp(r.occurred_at),
      job: jobLabel.get(r.job_id) ?? "Job",
      href: `/api/incident-pdf/${r.id}`,
    })),
    ...savedLogs.slice(0, 4).map((r) => ({
      id: r.id,
      sort: `${r.log_date}T12:00:00`,
      kind: "Daily log",
      title: clip((r.work_performed || "No work noted.").replace(/\s+/g, " ")),
      when: dayLabel(r.log_date),
      job: jobLabel.get(r.job_id) ?? "Job",
      href: `/api/field-report-pdf/log/${r.id}`,
    })),
    ...((extraRows ?? []) as Pick<Extra, "id" | "job_id" | "description" | "created_at">[]).map((r) => ({
      id: r.id,
      sort: r.created_at,
      kind: "Extra",
      title: clip(r.description.replace(/\s+/g, " ")),
      when: stamp(r.created_at),
      job: jobLabel.get(r.job_id) ?? "Job",
      href: `/api/field-report-pdf/extra/${r.id}`,
    })),
    ...((recentTmRows ?? []) as Pick<TmTicket, "id" | "job_id" | "super_name" | "ticket_date" | "created_at">[]).map((r) => ({
      id: r.id,
      sort: r.created_at,
      kind: "T&M",
      title: r.super_name,
      when: dayLabel(r.ticket_date),
      job: jobLabel.get(r.job_id) ?? "Job",
      href: `/api/tm-pdf/${r.id}`,
    })),
  ]
    .sort((a, b) => (a.sort < b.sort ? 1 : -1))
    .slice(0, 8);

  const invoices = (invoiceRows ?? []) as Invoice[];
  const invoiced = invoices.reduce((s, i) => s + i.total_amount, 0);
  const collected = invoices.filter((i) => i.paid_at).reduce((s, i) => s + i.total_amount, 0);
  const activeJobs = jobList.filter((j) => j.status === "active");
  const avgProgress = activeJobs.length ? activeJobs.reduce((s, j) => s + j.percent_complete, 0) / activeJobs.length : 0;
  const crewTotal = ((crewRows ?? []) as Pick<Profile, "id">[]).length;
  const assumptions = assumptionRow as CashFlowAssumptions | null;
  const negWeek = assumptions
    ? firstNegativeWeek(
        buildForecast(cash?.bank_balance ?? 0, invoices.filter((i) => !i.paid_at), (billRows ?? []) as Bill[], assumptions),
      )
    : null;
  const runwayWeeks = negWeek ?? 13;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
          <h1 className="display" style={{ fontSize: 22 }}>
            Command
          </h1>
          <span className="cc-chip">
            <span className="cc-dot" /> {crew.length} on site now
          </span>
        </div>
        <ExportPdfLink href="/api/dashboard-pdf" solid />
      </div>

      {followUpsDue.length > 0 && (
        <section className="cc-card" style={{ marginBottom: 20, borderColor: "rgba(245,166,35,.6)", background: "rgba(245,166,35,.07)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
            <b style={{ fontSize: 15 }}>
              {followUpsDue.length} bid follow-up{followUpsDue.length === 1 ? "" : "s"} due
            </b>
            <Link href="/crm" className="cc-btn sm">
              Open CRM
            </Link>
          </div>
          <div style={{ display: "grid", gap: 6, fontSize: 13 }}>
            {followUpsDue.map((b) => (
              <div key={b.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span>
                  <b>{b.name}</b> <span style={{ color: "var(--mute)" }}>· {b.stage === "submitted" ? "bid sent" : b.stage}</span>
                </span>
                <span className="mono" style={{ color: "var(--mute)" }}>{fmt(Number(b.value))}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tmToBill.length > 0 && (
        <section
          className="cc-card"
          style={{ marginBottom: 20, borderColor: "var(--line2)", background: "var(--panel2)" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
            <b style={{ fontSize: 15 }}>
              {tmToBill.length} signed T&amp;M ticket{tmToBill.length === 1 ? "" : "s"} need{tmToBill.length === 1 ? "s" : ""} to be billed
            </b>
            <Link href="/field-reports?tab=tm" className="cc-btn sm">
              Open T&amp;M tickets
            </Link>
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {tmToBill.map((t) => (
              <div
                key={t.id}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 8, fontSize: 13 }}
              >
                <div>
                  <b>{jobLabel.get(t.job_id) ?? "Job"}</b>
                  <div style={{ color: "var(--mute)", fontSize: 12 }}>
                    {t.super_name} · signed {t.signed_at ? new Date(t.signed_at).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" }) : t.ticket_date} · {t.hours} h
                    {t.status === "sent_to_gc" ? " · copy sent" : " · copy not sent yet"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <ExportPdfLink href={`/api/tm-pdf/${t.id}`} />
                  <ReportButton label="Mark billed" run={setTmStatus.bind(null, t.id, "billed")} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="cc-card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: recentReports.length ? 10 : 0 }}>
          <b style={{ fontSize: 15 }}>Field reports</b>
          <Link href="/field-reports" className="cc-btn ghost sm">
            Open field reports
          </Link>
        </div>
        {recentReports.length === 0 && <div style={{ color: "var(--mute)", fontSize: 13 }}>No field reports yet. Export PDF above saves this dashboard.</div>}
        <div style={{ display: "grid", gap: 8 }}>
          {recentReports.map((r) => (
            <div
              key={`${r.kind}-${r.id}`}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 8, fontSize: 13 }}
            >
              <div style={{ minWidth: 0 }}>
                <b>{r.job}</b>
                <div style={{ color: "var(--mute)", fontSize: 12 }}>
                  {r.kind} · {r.when} · {r.title}
                </div>
              </div>
              <ExportPdfLink href={r.href} />
            </div>
          ))}
        </div>
      </section>

      <div className="hub-bento">
        <section className="cc-card cc-in ink b-hero" style={{ "--i": 0 } as React.CSSProperties}>
          <div className="b-eyebrow">
            <span className="cc-dot" /> Cash on hand
          </div>
          <div className="b-big">
            <AnimatedValue value={cash?.bank_balance != null ? fmt(cash.bank_balance) : "—"} ms={1400} />
          </div>
          <div className="b-sub">{cash?.as_of_date ? `as of ${cash.as_of_date}` : "no cash snapshot yet"}</div>
          <div className="b-runway" aria-label={negWeek == null ? "Cash stays positive for all 13 weeks" : `Cash goes negative in week ${negWeek + 1}`}>
            {Array.from({ length: 13 }, (_, i) => (
              <i key={i} className={negWeek != null && i >= negWeek ? "neg" : ""} style={{ "--i": i } as React.CSSProperties} />
            ))}
          </div>
          <div className="b-legend">
            <span>13-week runway</span>
            <span>{negWeek == null ? "positive all 13 weeks" : `negative in week ${negWeek + 1}`}</span>
          </div>
        </section>
        <StatCard index={1} label="Open AR" value={fmt(cash?.open_ar ?? 0)} color="lime" hint="invoiced, not yet paid" />
        <StatCard index={2} label="Open AP" value={fmt(cash?.open_ap ?? 0)} color="amber" hint="bills unpaid" />
        <StatCard index={3} label="Bid pipeline" value={fmt(pipelineValue)} hint={`${openBids.length} open bid${openBids.length === 1 ? "" : "s"}`} />
        <StatCard index={4} label="Active jobs" value={String(jobList.filter((j) => j.status === "active").length)} hint="in progress" />
      </div>

      <div className="hub-rings">
        <Dial value={runwayWeeks} max={13} label="Cash runway" suffix=" wk" color={runwayWeeks < 6 ? "red" : runwayWeeks < 13 ? "amber" : "lime"} hint={negWeek == null ? "positive all 13 weeks" : `negative in week ${negWeek + 1}`} />
        <Dial value={invoiced > 0 ? (collected / invoiced) * 100 : 0} max={100} label="Collected" suffix="%" color="cyan" hint={invoiced > 0 ? `${fmt(collected)} of ${fmt(invoiced)}` : "no invoices yet"} />
        <Dial value={avgProgress} max={100} label="Job progress" suffix="%" color="lime" hint={`${activeJobs.length} active job${activeJobs.length === 1 ? "" : "s"}`} />
        <Dial value={crew.length} max={Math.max(crewTotal, crew.length, 1)} label="Crew on site" color="amber" hint={`of ${crewTotal} on the roster`} />
      </div>

      <div className="hub-cols">
        <section className="cc-card">
          <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 12 }}>
            Jobs
          </h3>
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ color: "var(--mute)", fontSize: 10.5, letterSpacing: 1, textAlign: "left" }}>
                <th style={{ padding: "6px 8px" }}>Job</th>
                <th style={{ padding: "6px 8px" }}>Status</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Contract</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>% Complete</th>
              </tr>
            </thead>
            <tbody>
              {jobList.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: "10px 8px", color: "var(--mute)" }}>
                    No jobs yet.
                  </td>
                </tr>
              )}
              {jobList.map((j) => (
                <tr key={j.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ padding: "10px 8px" }}>
                    <Link href={`/jobs/${j.id}`} style={{ color: "var(--text)" }}>
                      <b>{j.job_number}</b> {j.name}
                    </Link>
                    {latestLogByJob.get(j.id) && (
                      <div style={{ marginTop: 8 }}>
                        <ExportPdfLink href={`/api/field-report-pdf/log/${latestLogByJob.get(j.id)}`} solid />
                      </div>
                    )}
                  </td>
                  <td style={{ padding: "10px 8px" }}>
                    <Tag color={j.status === "active" ? "lime" : j.status === "holdback" ? "amber" : "mute"}>
                      {j.status}
                    </Tag>
                  </td>
                  <td className="mono" style={{ padding: "10px 8px", textAlign: "right" }}>
                    {fmt(j.contract_value)}
                  </td>
                  <td style={{ padding: "10px 8px", minWidth: 90 }}>
                    <div className="cc-bar">
                      <i style={{ width: `${j.percent_complete}%` }} />
                    </div>
                    <div className="mono" style={{ textAlign: "right", fontSize: 11, marginTop: 3 }}>{j.percent_complete}%</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="cc-card">
          <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 12 }}>
            Clocked in now
          </h3>
          <Link href="/live" style={{ display: "inline-block", fontSize: 12.5, marginBottom: 10, color: "var(--gold, inherit)" }}>
            See them on a map, or clock someone out →
          </Link>
          {crew.length === 0 && <div style={{ color: "var(--mute)", fontSize: 13 }}>Nobody is clocked in.</div>}
          <div style={{ display: "grid", gap: 8 }}>
            {crew.map((c) => (
              <div
                key={c.time_entry_id}
                style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 8 }}
              >
                <div>
                  <b>{personLabel({ full_name: c.worker_name, employee_number: c.worker_employee_number })}</b>
                  <div style={{ color: "var(--mute)", fontSize: 11.5 }}>{c.job_name}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="mono">{fmtTime(c.clock_in_at)}</div>
                  {c.geofence_ok === false && <Tag color="amber">off geofence</Tag>}
                  {c.geofence_ok == null && <Tag color="amber">location not checked</Tag>}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

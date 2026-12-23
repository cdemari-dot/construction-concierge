import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clean, wrap, embed, download } from "@/lib/tmPdf";
import { coBrand, loadDocSettings } from "@/lib/docSettings";
import { drawCoBrandLockup } from "@/lib/pdf/brand";
import { loadCcMark } from "@/lib/pdf/ccLogo";
import { personLabel } from "@/lib/employeeNumber";

const TZ = "America/Toronto";
const W = 612;
const H = 792;
const M = 48;
const INK = rgb(0.1, 0.1, 0.12);
const RED = rgb(0.8, 0.2, 0.2);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.85, 0.85, 0.87);
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: TZ, dateStyle: "long", timeStyle: "short" });

// Full incident report: who, what, where, when, treatment, follow-up, signature and photos.
export async function buildIncidentPdf(supabase: SupabaseClient, id: string): Promise<{ bytes: Uint8Array; filename: string }> {
  const { data: r, error } = await supabase.from("incident_reports").select("*").eq("id", id).single();
  if (error || !r) throw new Error(error?.message ?? "Report not found");

  const [{ data: job }, { data: company }, { data: reporter }, settings] = await Promise.all([
    supabase.from("jobs").select("job_number, name, address").eq("id", r.job_id).maybeSingle(),
    supabase.from("companies").select("*").eq("id", r.company_id).maybeSingle(),
    r.worker_id ? supabase.from("profiles").select("full_name, employee_number").eq("id", r.worker_id).maybeSingle() : Promise.resolve({ data: null }),
    loadDocSettings(supabase, r.company_id),
  ]);
  const j = job as { job_number: string; name: string; address: string | null } | null;
  const co = company as { name: string; logo_path?: string | null } | null;
  const reporterName = personLabel(reporter as { full_name: string; employee_number?: string | null } | null, "");

  const pdf = await PDFDocument.create();
  pdf.setTitle("Incident report");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [logoBytes, sigBytes, ccBytes, ...photoBytes] = await Promise.all([
    download(supabase, "company-logos", co?.logo_path),
    download(supabase, "signatures", `${r.company_id}/${r.job_id}/incident-${r.id}.png`),
    loadCcMark(),
    ...((r.photo_paths ?? []) as string[]).map((p) => download(supabase, "incident-photos", p)),
  ]);

  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const need = (h: number) => {
    if (y - h < M + 24) newPage();
  };
  const draw = (s: string, x: number, size = 10, f = font, color = INK) => page.drawText(clean(s), { x, y, size, font: f, color });
  const section = (title: string, keep = 40) => {
    need(keep);
    y -= 22;
    draw(title.toUpperCase(), M, 8.5, bold, MUTED);
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: RULE });
    y -= 14;
  };
  const row = (label: string, value: string) => {
    const lines = wrap(value || "-", font, 10, W - M * 2 - 150);
    need(14);
    draw(label, M, 10, font, MUTED);
    for (const l of lines) {
      need(14);
      draw(l, M + 150);
      y -= 14;
    }
    y -= 2;
  };

  const logo = logoBytes ? await embed(pdf, logoBytes) : null;
  const ccLogo = ccBytes ? await embed(pdf, ccBytes) : null;
  y = drawCoBrandLockup(
    page,
    font,
    bold,
    {
      companyName: co?.name,
      companyLogo: logo,
      ccLogo,
      contact: settings.contact,
      docTitle: "Incident report",
      docSubtitle: when(r.occurred_at),
      accent: RED,
    },
    y,
  ).y;

  section("Event");
  row("Type", String(r.incident_type));
  row("Date and time", when(r.occurred_at));
  row("Job", j ? `${j.job_number} · ${j.name}` : "");
  if (j?.address) row("Site address", j.address);
  row("Reported by", reporterName);
  row("Report submitted", when(r.created_at));
  row("Status", r.status === "closed" && r.closed_at ? `Closed ${when(r.closed_at)}` : String(r.status));

  section("Injury and treatment");
  row("Body part", r.body_part ?? "None recorded");
  row("First aid given", r.first_aid_given ? "Yes" : "No");
  row("First aid by", r.first_aid_by ?? "-");
  row("Needs medical attention", r.needs_medical ? "YES" : "No");
  row("Witness(es)", r.witness ?? "None recorded");

  section("Account and follow-up");
  for (const l of wrap(String(r.description ?? ""), font, 10.5, W - M * 2)) {
    need(15);
    draw(l, M, 10.5);
    y -= 15;
  }

  section("Signatures", 150);
  const sig = sigBytes ? await embed(pdf, sigBytes) : null;
  if (sig) {
    const s = Math.min(240 / sig.width, 80 / sig.height);
    page.drawImage(sig, { x: M, y: y - sig.height * s, width: sig.width * s, height: sig.height * s });
    y -= 88;
    draw(`Signed by reporter: ${reporterName}`, M);
    y -= 28;
  } else {
    draw("Reporter signature: ______________________________", M);
    y -= 28;
  }
  need(20);
  draw("Supervisor / office review: ______________________   Date: ____________", M);
  y -= 16;

  const maxH = (H - M * 2 - 70) / 2 - 18;
  for (const [i, bytes] of photoBytes.entries()) {
    const img = bytes ? await embed(pdf, bytes) : null;
    if (i % 2 === 0) {
      newPage();
      draw("PHOTOS", M, 8.5, bold, MUTED);
      y -= 18;
    }
    if (img) {
      const s = Math.min((W - M * 2) / img.width, maxH / img.height);
      page.drawImage(img, { x: M + (W - M * 2 - img.width * s) / 2, y: y - img.height * s, width: img.width * s, height: img.height * s });
    } else draw("This photo could not be placed in the PDF.", M);
    y -= maxH + 4;
    draw(`Photo ${i + 1}`, M, 9, font, MUTED);
    y -= 18;
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(clean(`${coBrand(co?.name)}  ·  Confidential  ·  Page ${i + 1} of ${pages.length}`), { x: M, y: 26, size: 8, font, color: MUTED }));

  return { bytes: await pdf.save(), filename: `Incident-${(j?.job_number ?? "job").replace(/[^A-Za-z0-9-]+/g, "_")}-${String(r.occurred_at).slice(0, 10)}.pdf` };
}

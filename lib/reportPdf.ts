import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clean, wrap, embed, download } from "@/lib/tmPdf";
import { coBrand, loadDocSettings } from "@/lib/docSettings";
import { drawCoBrandLockup } from "@/lib/pdf/brand";
import { loadCcMark } from "@/lib/pdf/ccLogo";
import { personLabel } from "@/lib/employeeNumber";

// PDFs for daily logs and extras. (Incidents and T&M tickets have their own, in incidentPdf.ts and tmPdf.ts.)

const TZ = "America/Toronto";
const W = 612; // US Letter
const H = 792;
const M = 48;
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.85, 0.85, 0.87);
const ACCENT = rgb(0.55, 0.75, 0.1);

const longDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-CA", { timeZone: TZ, dateStyle: "long" });
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: TZ, dateStyle: "long", timeStyle: "short" });
const safe = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, "_");

type Section = { title: string; rows?: [string, string][]; text?: string };
type Report = {
  companyId: string;
  jobId: string;
  personId: string | null;
  personLabel: string;
  title: string;
  date: string;
  sections: Section[];
  photos: { bucket: string; paths: string[] };
  signLine: string;
};

async function render(supabase: SupabaseClient, r: Report): Promise<{ bytes: Uint8Array; jobNumber: string }> {
  const [{ data: job }, { data: company }, { data: person }, settings] = await Promise.all([
    supabase.from("jobs").select("job_number, name, address").eq("id", r.jobId).maybeSingle(),
    supabase.from("companies").select("*").eq("id", r.companyId).maybeSingle(),
    r.personId ? supabase.from("profiles").select("full_name, employee_number").eq("id", r.personId).maybeSingle() : Promise.resolve({ data: null }),
    loadDocSettings(supabase, r.companyId),
  ]);
  const j = job as { job_number: string; name: string; address: string | null } | null;
  const co = company as { name: string; logo_path?: string | null } | null;
  const personName = personLabel(person as { full_name: string; employee_number?: string | null } | null, "");

  const pdf = await PDFDocument.create();
  pdf.setTitle(r.title);
  pdf.setProducer("Construction Concierge");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [logoBytes, ccBytes, ...photoBytes] = await Promise.all([
    download(supabase, "company-logos", co?.logo_path),
    loadCcMark(),
    ...r.photos.paths.map((p) => download(supabase, r.photos.bucket, p)),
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
      docTitle: r.title,
      docSubtitle: r.date,
      accent: ACCENT,
    },
    y,
  ).y;

  const job_: Section = {
    title: "Job",
    rows: [
      ["Job", j ? `${j.job_number} · ${j.name}` : "-"],
      ...(j?.address ? ([["Site address", j.address]] as [string, string][]) : []),
      [r.personLabel, personName || "-"],
    ],
  };

  for (const s of [job_, ...r.sections]) {
    need(54);
    y -= 22;
    draw(s.title.toUpperCase(), M, 8.5, bold, MUTED);
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: RULE });
    y -= 14;
    for (const [label, value] of s.rows ?? []) {
      need(14);
      draw(label, M, 10, font, MUTED);
      for (const l of wrap(value || "-", font, 10, W - M * 2 - 150)) {
        need(14);
        draw(l, M + 150);
        y -= 14;
      }
      y -= 2;
    }
    if (s.text !== undefined) {
      for (const l of wrap(s.text || "-", font, 10.5, W - M * 2)) {
        need(15);
        draw(l, M, 10.5);
        y -= 15;
      }
    }
  }

  need(50);
  y -= 34;
  draw(r.signLine, M);

  // Photos, two per page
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
    } else draw("This photo's file type could not be placed in the PDF.", M);
    y -= maxH + 4;
    draw(`Photo ${i + 1}`, M, 9, font, MUTED);
    y -= 18;
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(clean(`${coBrand(co?.name)}  ·  Page ${i + 1} of ${pages.length}`), { x: M, y: 26, size: 8, font, color: MUTED }));

  return { bytes: await pdf.save(), jobNumber: j?.job_number ?? "job" };
}

export async function buildDailyLogPdf(supabase: SupabaseClient, id: string): Promise<{ bytes: Uint8Array; filename: string }> {
  const { data: r, error } = await supabase.from("daily_logs").select("*").eq("id", id).single();
  if (error || !r) throw new Error(error?.message ?? "Daily log not found");

  const containers = (r.containers ?? []) as { type: string; qty: number; status: string }[];
  const sections: Section[] = [
    {
      title: "Day",
      rows: [
        ...(r.gps_lat != null && r.gps_lon != null ? ([["Geotag", `${Number(r.gps_lat).toFixed(6)}, ${Number(r.gps_lon).toFixed(6)}`]] as [string, string][]) : []),
        ["Crew on site", r.crew_count != null ? String(r.crew_count) : "-"],
        ["Weather", r.weather ?? "-"],
        ["Delays", r.delays || "None"],
      ],
    },
    { title: "Work performed", text: r.work_performed || "No work noted." },
  ];
  if (containers.length) sections.push({ title: "Containers", rows: containers.map((c) => [c.type, `${c.qty} (${c.status})`]) });
  if (r.hospital_name) {
    sections.push({
      title: "Closest hospital",
      rows: [
        ["Name", r.hospital_name],
        ["Address", r.hospital_address ?? "-"],
        ["Phone", r.hospital_phone ?? "-"],
        ["Distance", r.hospital_distance_m != null ? `${(r.hospital_distance_m / 1000).toFixed(1)} km` : "-"],
      ],
    });
  }

  const { bytes, jobNumber } = await render(supabase, {
    companyId: r.company_id,
    jobId: r.job_id,
    personId: r.foreman_id,
    personLabel: "Foreman",
    title: "Daily log",
    date: longDate(r.log_date),
    sections,
    photos: { bucket: "daily-log-photos", paths: r.photo_paths ?? [] },
    signLine: "Foreman signature: ______________________   Date: ____________",
  });
  return { bytes, filename: `Daily-log-${safe(jobNumber)}-${r.log_date}.pdf` };
}

export async function buildExtraPdf(supabase: SupabaseClient, id: string): Promise<{ bytes: Uint8Array; filename: string }> {
  const { data: r, error } = await supabase.from("extras").select("*").eq("id", id).single();
  if (error || !r) throw new Error(error?.message ?? "Extra not found");

  const day = new Date(r.created_at).toLocaleDateString("en-CA", { timeZone: TZ });
  const { bytes, jobNumber } = await render(supabase, {
    companyId: r.company_id,
    jobId: r.job_id,
    personId: r.reported_by,
    personLabel: "Reported by",
    title: "Extra work report",
    date: when(r.created_at),
    sections: [
      { title: "Extra work", text: r.description },
      {
        title: "Quantities",
        rows: [
          ["Hours", `${r.hours} h`],
          ["Materials", new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(Number(r.materials_cost ?? 0))],
          ["Authorized by", r.authorized_by || "Not recorded"],
        ],
      },
    ],
    // The app has no upload for extra photos yet, so there is no bucket to read.
    photos: { bucket: "", paths: [] },
    signLine: "Client approval: ______________________   Date: ____________",
  });
  return { bytes, filename: `Extra-${safe(jobNumber)}-${day}.pdf` };
}

import "server-only";
import { rgb, type RGB } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coBrand, loadDocSettings } from "@/lib/docSettings";
import { loadCcMark } from "@/lib/pdf/ccLogo";
import { renderFieldReportPdf, type ReportBlock, type ReportPhoto } from "@/lib/pdf/report";
import { download } from "@/lib/pdf/storage";
import { cad, qty } from "@/lib/pdf/text";

const TZ = "America/Toronto";
const GREEN: RGB = rgb(0.122, 0.639, 0.353);

type JobBits = { job_number: string; name: string; address: string | null; client_id: string | null };

const longDay = (ymd: string) =>
  new Date(`${ymd.slice(0, 10)}T12:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });

const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: TZ, dateStyle: "long", timeStyle: "short" });

const safeFile = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "") || "job";

async function brandFor(supabase: SupabaseClient, companyId: string) {
  const [{ data: company }, settings, ccLogo] = await Promise.all([
    supabase.from("companies").select("name, logo_path").eq("id", companyId).maybeSingle(),
    loadDocSettings(supabase, companyId),
    loadCcMark(),
  ]);
  const co = company as { name: string; logo_path?: string | null } | null;
  const companyLogo = await download(supabase, "company-logos", co?.logo_path);
  return { name: co?.name ?? "", contact: settings.contact, companyLogo, ccLogo };
}

async function jobContext(supabase: SupabaseClient, jobId: string) {
  const { data: job } = await supabase.from("jobs").select("job_number, name, address, client_id").eq("id", jobId).maybeSingle();
  const j = job as JobBits | null;
  let client = "";
  if (j?.client_id) {
    const { data } = await supabase.from("clients").select("name").eq("id", j.client_id).maybeSingle();
    client = (data as { name: string } | null)?.name ?? "";
  }
  return { job: j, client };
}

async function personName(supabase: SupabaseClient, id: string | null) {
  if (!id) return "";
  const { data } = await supabase.from("profiles").select("full_name").eq("id", id).maybeSingle();
  return (data as { full_name: string } | null)?.full_name ?? "";
}

function jobBlocks(job: JobBits | null, client: string): ReportBlock[] {
  const blocks: ReportBlock[] = [{ type: "section", title: "Job" }];
  blocks.push({ type: "row", label: "Job", value: job ? `${job.job_number} · ${job.name}` : "—" });
  if (job?.address) blocks.push({ type: "row", label: "Site address", value: job.address });
  if (client) blocks.push({ type: "row", label: "Client", value: client });
  return blocks;
}

export async function buildDailyLogPdf(supabase: SupabaseClient, id: string) {
  const { data: row, error } = await supabase.from("daily_logs").select("*").eq("id", id).single();
  if (error || !row) throw new Error(error?.message ?? "Report not found");

  const [{ job, client }, brand, foreman] = await Promise.all([
    jobContext(supabase, row.job_id),
    brandFor(supabase, row.company_id),
    personName(supabase, row.foreman_id),
  ]);

  const blocks: ReportBlock[] = [
    ...jobBlocks(job, client),
    { type: "section", title: "Daily log" },
    { type: "row", label: "Date", value: longDay(String(row.log_date)) },
    { type: "row", label: "Prepared by", value: foreman || "—" },
    { type: "row", label: "Crew on site", value: row.crew_count != null ? String(row.crew_count) : "Not recorded" },
    { type: "row", label: "Weather", value: row.weather ? String(row.weather) : "Not recorded" },
    { type: "section", title: "Work performed" },
    { type: "prose", text: String(row.work_performed ?? "").trim() || "No work noted." },
  ];

  if (row.delays) {
    blocks.push({ type: "section", title: "Delays" }, { type: "prose", text: String(row.delays) });
  }

  const containers = (Array.isArray(row.containers) ? row.containers : []) as { type?: string; qty?: number; status?: string }[];
  if (containers.length) {
    blocks.push({ type: "section", title: "Containers" });
    blocks.push({
      type: "prose",
      text: containers.map((c) => `${qty(Number(c.qty ?? 0))} × ${c.type || "container"} (${c.status || "recorded"})`).join("\n"),
    });
  }

  if (row.hospital_name) {
    blocks.push({ type: "section", title: "Nearest hospital" });
    blocks.push({ type: "row", label: "Hospital", value: String(row.hospital_name) });
    if (row.hospital_address) blocks.push({ type: "row", label: "Address", value: String(row.hospital_address) });
    if (row.hospital_phone) blocks.push({ type: "row", label: "Phone", value: String(row.hospital_phone) });
    if (row.hospital_distance_m != null) {
      blocks.push({ type: "row", label: "Distance", value: `${(Number(row.hospital_distance_m) / 1000).toFixed(1)} km` });
    }
  }

  if (row.gps_lat != null && row.gps_lon != null) {
    const lat = Number(row.gps_lat);
    const lon = Number(row.gps_lon);
    blocks.push({ type: "section", title: "Location" });
    blocks.push({ type: "row", label: "Coordinates", value: `${lat.toFixed(6)}, ${lon.toFixed(6)}` });
    blocks.push({ type: "row", label: "Map", value: `https://www.google.com/maps?q=${lat},${lon}`, link: true });
  }

  const paths = ((row.photo_paths ?? []) as string[]).filter(Boolean);
  const photos: ReportPhoto[] = await Promise.all(
    paths.map(async (p) => ({ bytes: await download(supabase, "daily-log-photos", p) })),
  );

  const date = String(row.log_date).slice(0, 10);
  const jobNo = safeFile(job?.job_number ?? "job");
  return renderFieldReportPdf({
    companyName: brand.name,
    companyLogo: brand.companyLogo,
    ccLogo: brand.ccLogo,
    contact: brand.contact,
    docTitle: "Daily log",
    docSubtitle: longDay(date),
    filename: `Daily-log-${jobNo}-${date}.pdf`,
    pdfTitle: `Daily log ${job?.job_number ?? ""} ${date}`.trim(),
    blocks,
    photos,
    footer: `${coBrand(brand.name)}  ·  Daily log`,
    accent: GREEN,
  });
}

export async function buildExtraPdf(supabase: SupabaseClient, id: string) {
  const { data: row, error } = await supabase.from("extras").select("*").eq("id", id).single();
  if (error || !row) throw new Error(error?.message ?? "Report not found");

  const [{ job, client }, brand, reporter] = await Promise.all([
    jobContext(supabase, row.job_id),
    brandFor(supabase, row.company_id),
    personName(supabase, row.reported_by),
  ]);

  const blocks: ReportBlock[] = [
    ...jobBlocks(job, client),
    { type: "section", title: "Extra" },
    { type: "row", label: "Reported", value: when(row.created_at) },
    { type: "row", label: "Reported by", value: reporter || "—" },
    { type: "row", label: "Status", value: row.change_order_id ? "Change order opened" : String(row.status ?? "reported").replaceAll("_", " ") },
    { type: "row", label: "Extra hours", value: `${qty(Number(row.hours ?? 0))} h` },
    { type: "row", label: "Materials", value: cad(Number(row.materials_cost ?? 0)) },
    { type: "row", label: "Authorized by", value: row.authorized_by ? String(row.authorized_by) : "—" },
    { type: "section", title: "Description" },
    { type: "prose", text: String(row.description ?? "") },
    {
      type: "section",
      title: "Change order",
    },
    {
      type: "prose",
      text: row.change_order_id
        ? "This extra was turned into a change order. Pricing and GC status live on the change order, not on this sheet."
        : "Not yet a change order. The office can price it from Field Reports.",
    },
  ];

  const date = String(row.created_at).slice(0, 10);
  const jobNo = safeFile(job?.job_number ?? "job");
  const ref = String(row.id).slice(0, 8);
  return renderFieldReportPdf({
    companyName: brand.name,
    companyLogo: brand.companyLogo,
    ccLogo: brand.ccLogo,
    contact: brand.contact,
    docTitle: "Extra",
    docSubtitle: longDay(date),
    filename: `Extra-${jobNo}-${date}-${ref}.pdf`,
    pdfTitle: `Extra ${job?.job_number ?? ""} ${date}`.trim(),
    blocks,
    footer: `${coBrand(brand.name)}  ·  Extra`,
    accent: GREEN,
  });
}

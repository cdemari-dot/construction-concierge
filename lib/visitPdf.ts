import "server-only";
import { rgb } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coBrand, loadDocSettings } from "@/lib/docSettings";
import { loadCcMark } from "@/lib/pdf/ccLogo";
import { renderFieldReportPdf, type ReportBlock, type ReportPhoto } from "@/lib/pdf/report";
import { download } from "@/lib/pdf/storage";
import { answerText, cleanSections, isAnswered, type Answers } from "@/lib/visits/form";
import { personLabel } from "@/lib/employeeNumber";
import type { SiteVisit, VisitPhoto } from "@/lib/types/database";

const TZ = "America/Toronto";
const GREEN = rgb(0.122, 0.639, 0.353);
const MAX_PHOTOS = 40;
const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-CA", { timeZone: TZ, dateStyle: "long" });
const stamp = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: TZ, dateStyle: "long", timeStyle: "short" });
const safe = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "") || "visit";

// The report for one site visit: who, where, when, every answer grouped by section, the walk-through notes,
// and the photos with their captions. Reads go through the caller's own Supabase client, so RLS keeps it in their company.
export async function buildVisitPdf(supabase: SupabaseClient, visitId: string): Promise<{ bytes: Uint8Array; filename: string }> {
  const { data, error } = await supabase.from("site_visits").select("*").eq("id", visitId).maybeSingle();
  if (error || !data) throw new Error(error?.message ?? "Visit not found");
  const v = data as SiteVisit;

  const [{ data: company }, { data: who }, { data: bid }, { data: photoRows }, settings, ccLogo] = await Promise.all([
    supabase.from("companies").select("name, logo_path").eq("id", v.company_id).maybeSingle(),
    v.assigned_to ? supabase.from("profiles").select("full_name, employee_number").eq("id", v.assigned_to).maybeSingle() : Promise.resolve({ data: null }),
    v.bid_id ? supabase.from("bids").select("name").eq("id", v.bid_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("visit_photos").select("*").eq("visit_id", v.id).order("taken_at").limit(MAX_PHOTOS),
    loadDocSettings(supabase, v.company_id),
    loadCcMark(),
  ]);
  const co = company as { name: string; logo_path?: string | null } | null;
  const companyLogo = await download(supabase, "company-logos", co?.logo_path);
  const sections = cleanSections(v.form);
  const answers = (v.answers ?? {}) as Answers;

  const blocks: ReportBlock[] = [];
  blocks.push({ type: "section", title: "Visit" });
  const row = (label: string, value: string | null | undefined) => {
    if (value && value.trim()) blocks.push({ type: "row", label, value });
  };
  row("Visit", v.title);
  row("Date", longDay(v.visit_on));
  row("Site address", v.address);
  row("On-site contact", [v.contact_name, v.contact_phone].filter(Boolean).join(", "));
  row("Visited by", who ? personLabel(who as { full_name: string; employee_number?: string | null }) : null);
  row("Bid", (bid as { name: string } | null)?.name);
  if (v.lat != null && v.lon != null) row("Location stamp", `${Number(v.lat).toFixed(6)}, ${Number(v.lon).toFixed(6)}`);
  row("Status", v.status === "done" ? `Finished${v.completed_at ? ` ${stamp(v.completed_at)}` : ""}` : "In progress");
  row("Office note", v.notes);

  let blank = 0;
  for (const s of sections) {
    const answered = s.questions.filter((q) => isAnswered(answers[q.id]) || Boolean(answers[q.id]?.note?.trim()));
    blank += s.questions.length - answered.length;
    if (answered.length === 0) continue;
    blocks.push({ type: "section", title: s.title });
    for (const q of answered) blocks.push({ type: "row", label: q.label, value: answerText(q, answers[q.id]) });
  }
  if (sections.length === 0) {
    blocks.push({ type: "section", title: "Questions" });
    blocks.push({ type: "prose", text: "No question list was used on this visit." });
  } else if (blank > 0) {
    blocks.push({ type: "prose", text: `${blank} question${blank === 1 ? " was" : "s were"} left blank.` });
  }

  blocks.push({ type: "section", title: "Notes from the walk-through" });
  blocks.push({ type: "prose", text: v.summary?.trim() || "No notes." });

  const rows = (photoRows ?? []) as VisitPhoto[];
  const photos: ReportPhoto[] = await Promise.all(
    rows.map(async (p) => ({
      bytes: await download(supabase, "visit-photos", p.path),
      caption: [p.area, p.caption].filter(Boolean).join(": ") || undefined,
    })),
  );

  const day = v.visit_on;
  return renderFieldReportPdf({
    companyName: co?.name,
    companyLogo,
    ccLogo,
    contact: settings.contact,
    docTitle: "Site visit report",
    docSubtitle: `${v.title} · ${longDay(day)}`,
    filename: `Site-visit-${safe(v.title)}-${day}.pdf`,
    pdfTitle: `Site visit report ${v.title}`,
    blocks,
    photos,
    footer: `${coBrand(co?.name)}  ·  Site visit report`,
    accent: GREEN,
  });
}

import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coBrand, loadDocSettings } from "@/lib/docSettings";

// Builds the full T&M ticket as a PDF: header, job, work performed, equipment and materials,
// the super's signature, where it was signed (GPS), and every photo. Quantities only, no prices.

const TZ = "America/Toronto";
const W = 612; // US Letter
const H = 792;
const M = 48;
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.85, 0.85, 0.87);
const ACCENT = rgb(0.55, 0.75, 0.1);

type Line = { item: string; qty: number; unit: string };

// The built-in PDF fonts only cover Latin-1 plus a few symbols; swap anything else so text never breaks the PDF.
const WIN_EXTRA = new Set("—–‘’“”•…€™".split(""));
export const clean = (s: unknown) =>
  String(s ?? "")
    .replace(/\r/g, "")
    .split("")
    .map((c) => (c === "\n" || (c.charCodeAt(0) >= 32 && c.charCodeAt(0) <= 255) || WIN_EXTRA.has(c) ? c : "?"))
    .join("");

const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ""));

export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of clean(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else {
        if (line) out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

function metersBetween(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(bLat - aLat);
  const dLon = r(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export async function embed(pdf: PDFDocument, bytes: Uint8Array): Promise<PDFImage | null> {
  try {
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return await pdf.embedPng(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return await pdf.embedJpg(bytes);
  } catch {
    /* unreadable image: skipped below */
  }
  return null;
}

export async function download(supabase: SupabaseClient, bucket: string, path: string | null | undefined) {
  if (!path) return null;
  const { data } = await supabase.storage.from(bucket).download(path);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

export async function buildTmPdf(supabase: SupabaseClient, ticketId: string): Promise<{ bytes: Uint8Array; filename: string }> {
  const { data: t, error } = await supabase.from("tm_tickets").select("*").eq("id", ticketId).single();
  if (error || !t) throw new Error(error?.message ?? "Ticket not found");

  const [{ data: job }, { data: company }, { data: all }, { data: author }] = await Promise.all([
    supabase.from("jobs").select("job_number, name, address, client_id, geofence_lat, geofence_lon").eq("id", t.job_id).maybeSingle(),
    supabase.from("companies").select("*").eq("id", t.company_id).maybeSingle(),
    supabase.from("tm_tickets").select("id").order("created_at"),
    t.created_by ? supabase.from("profiles").select("full_name").eq("id", t.created_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const j = job as { job_number: string; name: string; address: string | null; client_id: string | null; geofence_lat: number | null; geofence_lon: number | null } | null;
  const co = company as { name: string; logo_path?: string | null } | null;
  const { data: client } = j?.client_id ? await supabase.from("clients").select("name").eq("id", j.client_id).maybeSingle() : { data: null };
  const idx = ((all ?? []) as { id: string }[]).findIndex((x) => x.id === t.id);
  const ticketNo = `TM-${String((idx < 0 ? 0 : idx) + 1).padStart(4, "0")}`;

  const pdf = await PDFDocument.create();
  pdf.setTitle(`T&M ticket ${ticketNo}`);
  pdf.setProducer("Construction Concierge");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const [logoBytes, sigBytes, ...photoBytes] = await Promise.all([
    download(supabase, "company-logos", co?.logo_path),
    download(supabase, "signatures", t.super_signature_path),
    ...((t.photo_paths ?? []) as string[]).map((p) => download(supabase, "tm-ticket-photos", p)),
  ]);
  const logo = logoBytes ? await embed(pdf, logoBytes) : null;
  const sig = sigBytes ? await embed(pdf, sigBytes) : null;

  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const need = (h: number) => {
    if (y - h < M + 24) newPage();
  };
  const text = (s: string, x: number, size = 10, f: PDFFont = font, color = INK) => page.drawText(clean(s), { x, y, size, font: f, color });
  const rule = () => {
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: RULE });
  };
  const section = (title: string, keep = 40) => {
    need(keep);
    y -= 22;
    text(title.toUpperCase(), M, 8.5, bold, MUTED);
    y -= 6;
    rule();
    y -= 14;
  };
  const row = (label: string, value: string) => {
    const lines = wrap(value || "-", font, 10, W - M * 2 - 150);
    need(lines.length * 14);
    text(label, M, 10, font, MUTED);
    lines.forEach((l, i) => {
      page.drawText(l, { x: M + 150, y: y - i * 14, size: 10, font, color: INK });
    });
    y -= lines.length * 14 + 2;
  };

  // Header: "<company> x Construction Concierge", logo above it when there is one
  const companyName = co?.name ?? "";
  const settings = await loadDocSettings(supabase, t.company_id);
  const top = y;
  if (logo) {
    const k = Math.min(130 / logo.width, 30 / logo.height);
    page.drawImage(logo, { x: M, y: top - logo.height * k + 8, width: logo.width * k, height: logo.height * k });
  }
  const brandY = top - (logo ? 34 : 16);
  page.drawText(clean(coBrand(co?.name)), { x: M, y: brandY, size: 11.5, font: bold, color: INK });
  if (settings.contact) page.drawText(clean(settings.contact), { x: M, y: brandY - 12, size: 8.5, font, color: MUTED });
  page.drawText("T&M TICKET", { x: W - M - bold.widthOfTextAtSize("T&M TICKET", 18), y: y - 18, size: 18, font: bold, color: INK });
  const sub = `${ticketNo}  ·  ${new Date(`${t.ticket_date}T12:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" })}`;
  page.drawText(clean(sub), { x: W - M - font.widthOfTextAtSize(clean(sub), 10), y: y - 34, size: 10, font, color: MUTED });
  y -= 56;
  page.drawRectangle({ x: M, y, width: W - M * 2, height: 2, color: ACCENT });

  section("Job");
  row("Job", j ? `${j.job_number} · ${j.name}` : "-");
  if (j?.address) row("Site address", j.address);
  if ((client as { name: string } | null)?.name) row("Client", (client as { name: string }).name);
  row("GC super", [t.super_name, t.super_email].filter(Boolean).join("  ·  "));
  if ((author as { full_name: string } | null)?.full_name) row("Submitted by", (author as { full_name: string }).full_name);

  section("Work");
  if (t.work_area) row("Area / location", String(t.work_area));
  row("Labour hours", `${qty(Number(t.hours ?? 0))} h`);
  if (t.work_description) {
    need(20);
    text("Work performed", M, 10, font, MUTED);
    y -= 16;
    for (const l of wrap(String(t.work_description), font, 10.5, W - M * 2)) {
      need(15);
      text(l, M, 10.5);
      y -= 15;
    }
  }

  const lines = (title: string, rows: unknown) => {
    const list = (Array.isArray(rows) ? (rows as Line[]) : []).filter((r) => r.item);
    if (!list.length) return;
    section(title);
    for (const r of list) {
      need(16);
      text(String(r.item), M, 10);
      const q = `${qty(Number(r.qty))} ${r.unit ?? ""}`;
      page.drawText(clean(q), { x: W - M - font.widthOfTextAtSize(clean(q), 10), y, size: 10, font, color: INK });
      y -= 6;
      rule();
      y -= 12;
    }
  };
  lines("Equipment", t.equipment);
  lines("Materials", t.materials);

  // Signature
  section("Sign-off");
  need(130);
  if (sig) {
    const s = Math.min(240 / sig.width, 90 / sig.height);
    page.drawRectangle({ x: M, y: y - 100, width: 260, height: 100, borderColor: RULE, borderWidth: 0.8 });
    page.drawImage(sig, { x: M + 10, y: y - 95, width: sig.width * s, height: sig.height * s });
  } else {
    text("Not signed", M, 11, bold, rgb(0.8, 0.2, 0.2));
  }
  const signedAt = t.signed_at ? new Date(t.signed_at).toLocaleString("en-CA", { timeZone: TZ, dateStyle: "long", timeStyle: "short" }) : null;
  page.drawText(clean(`Signed by ${t.super_name}`), { x: M + 280, y: y - 20, size: 11, font: bold, color: INK });
  if (signedAt) page.drawText(clean(signedAt), { x: M + 280, y: y - 36, size: 10, font, color: MUTED });
  y -= 112;

  if (settings.terms) {
    section("Terms");
    for (const l of wrap(settings.terms, font, 9, W - M * 2)) {
      need(13);
      text(l, M, 9, font, MUTED);
      y -= 13;
    }
  }

  // Location
  section("Location (GPS when the ticket was saved)", 100);
  if (t.gps_lat != null && t.gps_lon != null) {
    const lat = Number(t.gps_lat);
    const lon = Number(t.gps_lon);
    row("Coordinates", `${lat.toFixed(6)}, ${lon.toFixed(6)}`);
    if (j?.geofence_lat != null && j?.geofence_lon != null) {
      const d = metersBetween(lat, lon, j.geofence_lat, j.geofence_lon);
      row("Distance to job site", d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`);
    }
    const url = `https://www.google.com/maps?q=${lat},${lon}`;
    need(16);
    text("Map", M, 10, font, MUTED);
    page.drawText(url, { x: M + 150, y, size: 10, font, color: rgb(0.1, 0.35, 0.8) });
    y -= 16;
  } else {
    row("Coordinates", "Not captured (location was off or unavailable on the device)");
  }

  // Photos, two per page
  const photos: { img: PDFImage | null; n: number }[] = [];
  for (const [i, b] of photoBytes.entries()) photos.push({ img: b ? await embed(pdf, b) : null, n: i + 1 });
  if (photos.length) {
    const boxH = (H - M * 2 - 70) / 2;
    for (let i = 0; i < photos.length; i++) {
      if (i % 2 === 0) {
        newPage();
        text(`PHOTOS  ·  ${ticketNo}`, M, 8.5, bold, MUTED);
        y -= 18;
      }
      const { img, n } = photos[i];
      const maxW = W - M * 2;
      const maxH = boxH - 18;
      if (img) {
        const s = Math.min(maxW / img.width, maxH / img.height);
        const w = img.width * s;
        const h = img.height * s;
        page.drawImage(img, { x: M + (maxW - w) / 2, y: y - h, width: w, height: h });
      } else {
        page.drawRectangle({ x: M, y: y - maxH, width: maxW, height: maxH, borderColor: RULE, borderWidth: 0.8 });
        page.drawText("This photo's file type could not be placed in the PDF.", { x: M + 16, y: y - maxH / 2, size: 10, font, color: MUTED });
      }
      y -= maxH + 4;
      text(`Photo ${n}`, M, 9, font, MUTED);
      y -= 18;
    }
  }

  // Footer on every page
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const f = clean(`${coBrand(companyName)}  ·  ${ticketNo}  ·  Page ${i + 1} of ${pages.length}`);
    p.drawText(f, { x: M, y: 26, size: 8, font, color: MUTED });
  });

  const safe = (j?.job_number ?? "job").replace(/[^A-Za-z0-9-]+/g, "_");
  return { bytes: await pdf.save(), filename: `TM-${safe}-${t.ticket_date}-${ticketNo}.pdf` };
}

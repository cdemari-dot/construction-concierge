import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { drawCoBrandLockup, PDF_PAGE } from "./brand";
import { embed } from "./embed";
import { clean, wrap } from "./text";

const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.85, 0.85, 0.87);
const LINK = rgb(0.1, 0.35, 0.7);

export type ReportBlock =
  | { type: "section"; title: string }
  | { type: "row"; label: string; value: string; link?: boolean }
  | { type: "prose"; text: string };

export type ReportPhoto = { bytes: Uint8Array | null; caption?: string };

export type FieldReportInput = {
  companyName: string | null | undefined;
  companyLogo: Uint8Array | null;
  ccLogo: Uint8Array | null;
  contact?: string;
  docTitle: string;
  docSubtitle?: string;
  filename: string;
  pdfTitle: string;
  blocks: ReportBlock[];
  photos?: ReportPhoto[];
  /** Left side of the footer. Page numbers are added on every page. */
  footer: string;
  accent?: RGB;
};

// Renders a letter-size field report. Logos are embedded bytes, never remote URLs,
// so a missing or unreadable image becomes the name / CC monogram instead of a broken picture.
export async function renderFieldReportPdf(input: FieldReportInput): Promise<{ bytes: Uint8Array; filename: string }> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(input.pdfTitle);
  pdf.setAuthor(clean((input.companyName ?? "").trim() || "Contractor"));
  pdf.setProducer("Construction Concierge");
  pdf.setCreator("Construction Concierge");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const companyLogo = input.companyLogo ? await embed(pdf, input.companyLogo) : null;
  const ccLogo = input.ccLogo ? await embed(pdf, input.ccLogo) : null;

  const ctx = openPage(pdf, font, bold);
  const lockup = drawCoBrandLockup(
    ctx.page,
    font,
    bold,
    {
      companyName: input.companyName,
      companyLogo,
      ccLogo,
      contact: input.contact,
      docTitle: input.docTitle,
      docSubtitle: input.docSubtitle,
      accent: input.accent,
    },
    ctx.y,
  );
  ctx.y = lockup.y;

  for (const block of input.blocks) {
    if (block.type === "section") ctx.section(block.title);
    else if (block.type === "row") ctx.row(block.label, block.value, block.link ? LINK : INK);
    else ctx.prose(block.text);
  }

  const photos = input.photos ?? [];
  if (photos.length) {
    const maxH = (PDF_PAGE.height - PDF_PAGE.margin * 2 - 70) / 2 - 18;
    const maxW = PDF_PAGE.width - PDF_PAGE.margin * 2;
    for (let i = 0; i < photos.length; i++) {
      if (i % 2 === 0) {
        ctx.newPage();
        ctx.draw("PHOTOS", PDF_PAGE.margin, 8.5, bold, MUTED);
        ctx.y -= 18;
      }
      const img = photos[i].bytes ? await embed(pdf, photos[i].bytes as Uint8Array) : null;
      if (img) {
        const s = Math.min(maxW / img.width, maxH / img.height);
        const w = img.width * s;
        const h = img.height * s;
        ctx.page.drawImage(img, { x: PDF_PAGE.margin + (maxW - w) / 2, y: ctx.y - h, width: w, height: h });
      } else {
        ctx.page.drawRectangle({
          x: PDF_PAGE.margin,
          y: ctx.y - maxH,
          width: maxW,
          height: maxH,
          borderColor: RULE,
          borderWidth: 0.8,
        });
        ctx.page.drawText("This photo could not be placed in the PDF.", {
          x: PDF_PAGE.margin + 16,
          y: ctx.y - maxH / 2,
          size: 10,
          font,
          color: MUTED,
        });
      }
      ctx.y -= maxH + 4;
      const cap = photos[i].caption?.trim();
      const capLine = cap ? wrap(`${i + 1}. ${cap}`, font, 9, PDF_PAGE.width - PDF_PAGE.margin * 2)[0] : `Photo ${i + 1} of ${photos.length}`;
      ctx.draw(capLine, PDF_PAGE.margin, 9, font, MUTED);
      ctx.y -= 18;
    }
  }

  const pages = pdf.getPages();
  const foot = clean(input.footer);
  pages.forEach((p, i) => {
    p.drawLine({
      start: { x: PDF_PAGE.margin, y: 40 },
      end: { x: PDF_PAGE.width - PDF_PAGE.margin, y: 40 },
      thickness: 0.4,
      color: RULE,
    });
    p.drawText(clean(`${foot}  ·  Page ${i + 1} of ${pages.length}`), {
      x: PDF_PAGE.margin,
      y: 26,
      size: 8,
      font,
      color: MUTED,
    });
  });

  return { bytes: await pdf.save(), filename: input.filename };
}

function openPage(pdf: PDFDocument, font: PDFFont, bold: PDFFont) {
  let page: PDFPage = pdf.addPage([PDF_PAGE.width, PDF_PAGE.height]);
  const ctx = {
    page,
    y: PDF_PAGE.height - PDF_PAGE.margin,
    newPage() {
      page = pdf.addPage([PDF_PAGE.width, PDF_PAGE.height]);
      ctx.page = page;
      ctx.y = PDF_PAGE.height - PDF_PAGE.margin;
    },
    need(h: number) {
      if (ctx.y - h < PDF_PAGE.margin + 28) ctx.newPage();
    },
    draw(s: string, x: number, size = 10, f: PDFFont = font, color = INK) {
      ctx.page.drawText(clean(s), { x, y: ctx.y, size, font: f, color });
    },
    section(title: string) {
      ctx.need(40);
      ctx.y -= 20;
      ctx.draw(title.toUpperCase(), PDF_PAGE.margin, 8.5, bold, MUTED);
      ctx.y -= 6;
      ctx.page.drawLine({
        start: { x: PDF_PAGE.margin, y: ctx.y },
        end: { x: PDF_PAGE.width - PDF_PAGE.margin, y: ctx.y },
        thickness: 0.6,
        color: RULE,
      });
      ctx.y -= 14;
    },
    row(label: string, value: string, color = INK) {
      const lines = wrap(value || "—", font, 10, PDF_PAGE.width - PDF_PAGE.margin * 2 - 156);
      // Long labels (a full question) wrap inside their own column instead of running into the answer.
      const labelLines = wrap(label, font, 10, 146);
      const rows = Math.max(lines.length, labelLines.length);
      ctx.need(rows * 14 + 4);
      labelLines.forEach((line, i) => {
        ctx.page.drawText(clean(line), { x: PDF_PAGE.margin, y: ctx.y - i * 14, size: 10, font, color: MUTED });
      });
      lines.forEach((line, i) => {
        ctx.page.drawText(line, { x: PDF_PAGE.margin + 156, y: ctx.y - i * 14, size: 10, font, color });
      });
      ctx.y -= rows * 14 + 3;
    },
    prose(text: string) {
      const lines = wrap(text?.trim() ? text : "—", font, 10.5, PDF_PAGE.width - PDF_PAGE.margin * 2);
      for (const line of lines) {
        ctx.need(15);
        ctx.draw(line, PDF_PAGE.margin, 10.5);
        ctx.y -= 14;
      }
      ctx.y -= 2;
    },
  };
  return ctx;
}

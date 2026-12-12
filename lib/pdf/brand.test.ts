import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { deflateSync, inflateSync } from "node:zlib";
import { test } from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { drawCoBrandLockup, fitBox, TIMES } from "./brand";
import { pdfInlineResponse } from "./response";
import { renderFieldReportPdf } from "./report";
import { cad, clean, qty, wrap } from "./text";

function crc32(buf: Buffer) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}

function solidPng(w: number, h: number, rgba: [number, number, number, number]) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const i = row + 1 + x * 4;
      raw[i] = rgba[0];
      raw[i + 1] = rgba[1];
      raw[i + 2] = rgba[2];
      raw[i + 3] = rgba[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

// pdf-lib writes WinAnsi text as hex strings, often inside compressed streams.
function textOf(bytes: Uint8Array) {
  const raw = Buffer.from(bytes);
  const chunks = [raw];
  const source = raw.toString("latin1");
  const streams = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streams.exec(source))) {
    try {
      chunks.push(inflateSync(Buffer.from(match[1], "latin1")));
    } catch {
      /* not a flate stream */
    }
  }
  const all = Buffer.concat(chunks).toString("latin1");
  let out = "";
  const hex = /<([0-9A-Fa-f\s]+)>/g;
  while ((match = hex.exec(all))) {
    const digits = match[1].replace(/\s+/g, "");
    if (digits.length >= 2 && digits.length % 2 === 0) out += Buffer.from(digits, "hex").toString("latin1");
    out += "\n";
  }
  return out;
}

const imageCount = (bytes: Uint8Array) => (Buffer.from(bytes).toString("latin1").match(/\/Subtype \/Image/g) ?? []).length;

test("fitBox scales a wide logo down into the lockup slot", () => {
  const box = fitBox(800, 200, 156, 34);
  assert.ok(box.width <= 156.01);
  assert.ok(box.height <= 34.01);
  assert.ok(Math.abs(box.width / box.height - 4) < 0.01);
});

test("fitBox returns nothing for a degenerate image", () => {
  assert.deepEqual(fitBox(0, 10, 34, 34), { width: 0, height: 0 });
});

test("clean keeps the times sign and swaps emoji", () => {
  assert.equal(clean(`Demstos ${TIMES} CC`), `Demstos ${TIMES} CC`);
  assert.equal(clean("crack \u{1f6a7}"), "crack ?");
});

test("cad and qty stay inside the PDF font", () => {
  assert.equal(cad(1250.5), "$1,250.50");
  assert.equal(cad(-20), "-$20.00");
  assert.equal(qty(2), "2");
  assert.equal(qty(1.5), "1.5");
});

test("wrap preserves blank lines", async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  assert.deepEqual(wrap("one\n\ntwo", font, 10, 200), ["one", "", "two"]);
});

async function fonts() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  return { pdf, page, font, bold };
}

test("lockup with both logos does not collide with the title", async () => {
  const { pdf, page, font, bold } = await fonts();
  const company = await pdf.embedPng(solidPng(420, 140, [18, 52, 86, 255]));
  const cc = await pdf.embedPng(solidPng(80, 80, [0, 0, 0, 255]));
  const layout = drawCoBrandLockup(
    page,
    font,
    bold,
    { companyName: "Demstos", companyLogo: company, ccLogo: cc, docTitle: "Daily log", docSubtitle: "December 12, 2026", contact: "office@demstos.example" },
    744,
  );
  assert.ok(layout.titleLeft !== null, "short names sit on the same row as the logos");
  assert.ok(layout.titleLeft >= layout.lockupRight - 0.5);
  assert.ok(layout.y < 700);
  const bytes = await pdf.save();
  const saved = textOf(bytes);
  assert.match(saved, /Demstos x Construction Concierge/);
  assert.match(saved, /DAILY LOG/);
  assert.ok(imageCount(bytes) >= 2);
});

test("missing company logo falls back to the name beside the CC mark", async () => {
  const { pdf, page, font, bold } = await fonts();
  const cc = await pdf.embedPng(solidPng(80, 80, [0, 0, 0, 255]));
  const layout = drawCoBrandLockup(
    page,
    font,
    bold,
    { companyName: "Demstos", companyLogo: null, ccLogo: cc, docTitle: "Extra", docSubtitle: "December 12, 2026" },
    744,
  );
  assert.ok(layout.titleLeft === null || layout.titleLeft >= layout.lockupRight - 0.5);
  const bytes = await pdf.save();
  const saved = textOf(bytes);
  assert.match(saved, /Demstos/);
  assert.match(saved, /Construction Concierge/);
  assert.equal(imageCount(bytes), 1);
});

test("missing both logos still exports, with a CC monogram", async () => {
  const { pdf, page, font, bold } = await fonts();
  const layout = drawCoBrandLockup(
    page,
    font,
    bold,
    { companyName: "   ", companyLogo: null, ccLogo: null, docTitle: "Incident report" },
    744,
  );
  assert.ok(layout.y < 744);
  const saved = textOf(await pdf.save());
  assert.match(saved, /Contractor x Construction Concierge/);
  assert.match(saved, /^CC$/m);
});

test("a very long company name still clears the title", async () => {
  const { pdf, page, font, bold } = await fonts();
  const layout = drawCoBrandLockup(
    page,
    font,
    bold,
    {
      companyName: "Demstos Demolition Abatement and Environmental Services Incorporated",
      companyLogo: null,
      ccLogo: null,
      docTitle: "Incident report",
      docSubtitle: "December 12, 2026 at 10:30 a.m.",
    },
    744,
  );
  assert.ok(layout.titleLeft === null || layout.titleLeft >= layout.lockupRight - 0.5);
  assert.match(textOf(await pdf.save()), /Construction Concierge/);
});

test("renderFieldReportPdf builds a real multi-page PDF and survives a bad logo", async () => {
  const cc = await readFile(new URL("../../public/brand/logo-mark.png", import.meta.url));
  const company = solidPng(480, 160, [20, 40, 70, 255]);
  const { bytes, filename } = await renderFieldReportPdf({
    companyName: "Demstos",
    companyLogo: company,
    ccLogo: new Uint8Array(cc),
    contact: "416-555-0142",
    docTitle: "Daily log",
    docSubtitle: "December 12, 2026",
    filename: "Daily-log-1042-2026-12-12.pdf",
    pdfTitle: "Daily log 1042",
    footer: "Demstos x Construction Concierge  ·  Daily log",
    blocks: [
      { type: "section", title: "Job" },
      { type: "row", label: "Job", value: "1042 · King St abatement" },
      { type: "row", label: "Site address", value: "100 King Street West, Toronto" },
      { type: "section", title: "Work performed" },
      { type: "prose", text: "Removed the second layer of tile in the east stair.\nCrew found a crack \u{1f6a7} and stopped." },
      { type: "section", title: "Notes" },
      { type: "prose", text: Array.from({ length: 80 }, (_, i) => `Line ${i + 1} of the daily record stays inside the margins.`).join("\n") },
    ],
    photos: [{ bytes: solidPng(120, 80, [180, 40, 40, 255]) }, { bytes: new Uint8Array([1, 2, 3, 4]) }],
  });
  assert.equal(filename, "Daily-log-1042-2026-12-12.pdf");
  assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), "%PDF-");
  const saved = textOf(bytes);
  assert.match(saved, /Demstos x Construction Concierge/);
  assert.match(saved, /King St abatement/);
  assert.match(saved, /This photo could not be placed in the PDF/);
  assert.match(saved, /Page 1 of /);
  assert.match(saved, /Page 2 of /);
  const doc = await PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() >= 2);
  assert.equal(doc.getTitle(), "Daily log 1042");
  assert.equal(doc.getPage(0).getWidth(), 612);
  assert.equal(doc.getPage(0).getHeight(), 792);
});

test("an unreadable company logo falls back to the name and still embeds CC", async () => {
  const cc = await readFile(new URL("../../public/brand/logo-mark.png", import.meta.url));
  const { bytes } = await renderFieldReportPdf({
    companyName: "Demstos",
    companyLogo: new Uint8Array([1, 2, 3, 4]),
    ccLogo: new Uint8Array(cc),
    docTitle: "Extra",
    docSubtitle: "December 12, 2026",
    filename: "Extra.pdf",
    pdfTitle: "Extra",
    footer: "Demstos x Construction Concierge  ·  Extra",
    blocks: [
      { type: "section", title: "Extra" },
      { type: "row", label: "Materials", value: cad(84) },
      { type: "prose", text: "Super asked for an extra dumpster." },
    ],
  });
  const saved = textOf(bytes);
  assert.match(saved, /Demstos/);
  assert.match(saved, /\$84\.00/);
  assert.match(saved, /extra dumpster/);
  // The CC mark is a transparent PNG, so pdf-lib stores the pixels and a soft mask.
  assert.ok(imageCount(bytes) >= 1);
  assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), "%PDF-");
});

test("pdf response is a PDF, not HTML", async () => {
  const res = pdfInlineResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'Daily log "draft".pdf');
  assert.equal(res.headers.get("Content-Type"), "application/pdf");
  assert.equal(res.headers.get("Content-Disposition"), 'inline; filename="Daily_log_draft.pdf"');
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0, 4).toString(), "%PDF");
});

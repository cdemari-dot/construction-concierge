import type { PDFFont } from "pdf-lib";

// The built-in PDF fonts only cover Latin-1 plus a few symbols; swap anything else so text never breaks the PDF.
const WIN_EXTRA = new Set("—–‘’“”•…€™".split(""));

export const clean = (s: unknown) => {
  let out = "";
  for (const c of String(s ?? "").replace(/\r/g, "")) {
    const code = c.codePointAt(0) ?? 0;
    if (c === "\n" || (c.length === 1 && code >= 32 && code <= 255) || WIN_EXTRA.has(c)) out += c;
    else out += "?";
  }
  return out;
};

export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of clean(text).split("\n")) {
    const words = para.split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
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

export function cad(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  const sign = v < 0 ? "-" : "";
  const [dollars, cents] = Math.abs(v).toFixed(2).split(".");
  return `${sign}$${dollars.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

export function qty(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

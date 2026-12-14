import { PDFDocument, type PDFImage } from "pdf-lib";

// png and jpeg only. Anything else (webp, svg, heic, a missing file) returns null so the caller can fall back.
export async function embed(pdf: PDFDocument, bytes: Uint8Array): Promise<PDFImage | null> {
  try {
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50) return await pdf.embedPng(bytes);
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return await pdf.embedJpg(bytes);
  } catch {
    /* unreadable image: caller draws a fallback instead of a broken image */
  }
  return null;
}

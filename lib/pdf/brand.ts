import { rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { coBrand } from "../docSettings";
import { clean, wrap } from "./text";

// Letterhead lockup: [company logo] × [CC logo]. No company logo (or a file the PDF
// can't embed) falls back to the company name in that same spot, so export still finishes.
export const TIMES = "\u00d7";
export const PDF_PAGE = { width: 612, height: 792, margin: 48 } as const;

const MARK = 34;
const INK = rgb(0.09, 0.09, 0.11);
const MUTED = rgb(0.4, 0.4, 0.44);

export function fitBox(width: number, height: number, maxW: number, maxH: number) {
  if (!(width > 0) || !(height > 0) || !(maxW > 0) || !(maxH > 0)) return { width: 0, height: 0 };
  const s = Math.min(maxW / width, maxH / height);
  return { width: width * s, height: height * s };
}

export type LockupInput = {
  companyName: string | null | undefined;
  companyLogo: PDFImage | null;
  ccLogo: PDFImage | null;
  contact?: string;
  docTitle: string;
  docSubtitle?: string;
  accent?: RGB;
};

export type LockupLayout = {
  y: number;
  lockupRight: number;
  /** Left edge of the title when it shares the logo row. Null when the title sits above the logos. */
  titleLeft: number | null;
};

export function drawCoBrandLockup(page: PDFPage, font: PDFFont, bold: PDFFont, input: LockupInput, top: number): LockupLayout {
  const left = PDF_PAGE.margin;
  const right = PDF_PAGE.width - PDF_PAGE.margin;
  const name = (input.companyName ?? "").trim() || "Contractor";
  const caption = clean(coBrand(name));
  const title = clean(input.docTitle).toUpperCase();
  const subtitle = input.docSubtitle ? clean(input.docSubtitle) : "";

  const timesSize = 13;
  const timesW = font.widthOfTextAtSize(TIMES, timesSize);
  const gap = 8;
  const titleSize = 14;
  const titleW = bold.widthOfTextAtSize(title || "REPORT", titleSize);
  const subW = subtitle ? font.widthOfTextAtSize(subtitle, 9) : 0;
  const rightBlock = Math.max(titleW, subW);
  const minLockup = MARK + timesW + gap * 2 + 72;
  const besideRoom = right - left - rightBlock - 16;
  const titleBeside = besideRoom >= minLockup;
  const lockupMax = titleBeside ? besideRoom : right - left;
  const pieceMax = Math.max(48, lockupMax - MARK - timesW - gap * 2);

  let nameSize = 13;
  let logoBox = { width: 0, height: 0 };
  let leftW = 0;
  if (input.companyLogo) {
    logoBox = fitBox(input.companyLogo.width, input.companyLogo.height, Math.min(156, pieceMax), MARK);
    leftW = logoBox.width;
  } else {
    const label = clean(name);
    while (nameSize > 8 && bold.widthOfTextAtSize(label, nameSize) > pieceMax) nameSize -= 0.5;
    leftW = Math.min(bold.widthOfTextAtSize(label, nameSize), pieceMax);
  }

  const ccBox = input.ccLogo ? fitBox(input.ccLogo.width, input.ccLogo.height, MARK, MARK) : { width: MARK, height: MARK };
  const rowH = Math.max(logoBox.height, ccBox.height, MARK);

  let y = top;
  let titleLeft: number | null = null;
  if (titleBeside) {
    titleLeft = right - titleW;
    page.drawText(title, { x: titleLeft, y: top - titleSize, size: titleSize, font: bold, color: INK });
    if (subtitle) page.drawText(subtitle, { x: right - subW, y: top - titleSize - 13, size: 9, font, color: MUTED });
  } else {
    page.drawText(title, { x: right - titleW, y: y - titleSize, size: titleSize, font: bold, color: INK });
    y -= titleSize + 4;
    if (subtitle) {
      page.drawText(subtitle, { x: right - subW, y: y - 10, size: 9, font, color: MUTED });
      y -= 16;
    } else y -= 6;
  }

  const rowTop = titleBeside ? top : y;
  const rowBottom = rowTop - rowH;
  let x = left;

  if (input.companyLogo && logoBox.width > 0) {
    const iy = rowBottom + (rowH - logoBox.height) / 2;
    page.drawImage(input.companyLogo, { x, y: iy, width: logoBox.width, height: logoBox.height });
    x += logoBox.width;
  } else {
    const shown = ellipsize(clean(name), bold, nameSize, leftW);
    const baseline = rowBottom + (rowH - nameSize) / 2 + nameSize * 0.18;
    page.drawText(shown, { x, y: baseline, size: nameSize, font: bold, color: INK });
    x += bold.widthOfTextAtSize(shown, nameSize);
  }

  x += gap;
  const timesBaseline = rowBottom + (rowH - timesSize) / 2 + 2;
  page.drawText(TIMES, { x, y: timesBaseline, size: timesSize, font, color: MUTED });
  x += timesW + gap;

  if (input.ccLogo && ccBox.width > 0) {
    const iy = rowBottom + (rowH - ccBox.height) / 2;
    page.drawImage(input.ccLogo, { x, y: iy, width: ccBox.width, height: ccBox.height });
    x += ccBox.width;
  } else {
    const s = MARK;
    const iy = rowBottom + (rowH - s) / 2;
    page.drawRectangle({ x, y: iy, width: s, height: s, color: rgb(0.06, 0.06, 0.07) });
    const lw = bold.widthOfTextAtSize("CC", 11);
    page.drawText("CC", { x: x + (s - lw) / 2, y: iy + (s - 11) / 2 + 1, size: 11, font: bold, color: rgb(1, 1, 1) });
    x += s;
  }

  let cursor = rowBottom - 16;
  for (const line of wrap(caption, font, 8.5, right - left)) {
    page.drawText(line, { x: left, y: cursor, size: 8.5, font, color: MUTED });
    cursor -= 11;
  }
  const contact = input.contact?.trim();
  if (contact) {
    cursor -= 1;
    for (const line of wrap(contact, font, 8, right - left)) {
      page.drawText(line, { x: left, y: cursor, size: 8, font, color: MUTED });
      cursor -= 10;
    }
  }
  cursor -= 4;
  page.drawRectangle({ x: left, y: cursor, width: right - left, height: 2, color: input.accent ?? rgb(0.08, 0.08, 0.09) });
  return { y: cursor - 16, lockupRight: x, titleLeft };
}

function ellipsize(text: string, font: PDFFont, size: number, maxW: number) {
  if (font.widthOfTextAtSize(text, size) <= maxW + 0.5) return text;
  const ell = "\u2026";
  let shown = text;
  while (shown.length > 1 && font.widthOfTextAtSize(shown + ell, size) > maxW) shown = shown.slice(0, -1);
  return shown + ell;
}

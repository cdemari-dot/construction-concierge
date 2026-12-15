// Reads a CSV export (QuickBooks, a bank, a spreadsheet saved as CSV) into bill or invoice rows.
// Runs in the browser for the preview and again on the server before anything is saved.

export interface BillRow {
  vendor: string;
  description: string;
  amount: number;
  due_date: string | null; // YYYY-MM-DD
  job: string; // job number or name as written; "" = company overhead
  paid: boolean;
  paid_at: string | null;
}

export interface InvoiceRow {
  invoice_number: string;
  job: string;
  subtotal: number;
  hst_amount: number;
  holdback_amount: number;
  issued_at: string;
  due_at: string | null;
  paid: boolean;
  paid_at: string | null;
}

export interface Parsed<T> {
  rows: { line: number; row: T | null; errors: string[]; notes: string[] }[];
  missingColumns: string[];
  headers: string[];
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim() !== "")) out.push(row.map((x) => x.trim()));
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) out.push(row.map((x) => x.trim()));
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function parseAmount(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  // 11.300,00 or 11300,00 (comma as the decimal mark) as well as 11,300.00
  const euro = /,\d{1,2}$/.test(s) && !/\.\d{1,2}$/.test(s);
  const n = Number((euro ? s.replace(/\./g, "").replace(",", ".") : s).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && /\d/.test(s) ? (neg ? -n : n) : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
};

// 2026-12-15, 12/15/2026, 15/12/2026 (when the first number cannot be a month), Dec 15, 2026, 15 Dec 2026.
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return +m[1] > 12 ? iso(y, +m[2], +m[1]) : iso(y, +m[1], +m[2]);
  }
  m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m && MONTHS.includes(m[1].toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})$/);
  if (m && MONTHS.includes(m[2].toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  return null;
}

const ALIASES: Record<string, string[]> = {
  vendor: ["vendor", "vendorname", "supplier", "payee", "name"],
  description: ["description", "memo", "details", "note", "notes"],
  amount: ["amount", "total", "amountdue", "openbalance", "balance"],
  due: ["duedate", "due", "datedue"],
  job: ["job", "jobnumber", "jobno", "jobname", "project", "customerjob"],
  status: ["status", "paid", "paidstatus"],
  paid_at: ["paiddate", "datepaid", "paidon"],
  invoice: ["invoice", "invoicenumber", "invoiceno", "invoicenum", "num", "number"],
  subtotal: ["subtotal", "amountbeforetax", "net", "pretax"],
  hst: ["hst", "hstamount", "tax", "gst", "taxamount"],
  total: ["total", "totalamount", "amount", "invoicetotal"],
  holdback: ["holdback", "holdbackamount", "retainage", "retention"],
  issued: ["issued", "issueddate", "issuedate", "issuedat", "date", "invoicedate"],
};

function columns(headers: string[], wanted: string[]): Record<string, number> {
  const h = headers.map(norm);
  const out: Record<string, number> = {};
  for (const key of wanted) {
    const at = ALIASES[key].map((a) => h.indexOf(a)).filter((i) => i >= 0 && !Object.values(out).includes(i))[0];
    if (at !== undefined) out[key] = at;
  }
  return out;
}

const isPaidWord = (s: string) => /^(paid|yes|y|true|1|closed)$/i.test(s.trim());

export function parseBills(table: string[][]): Parsed<BillRow> {
  const headers = table[0] ?? [];
  const col = columns(headers, ["vendor", "description", "amount", "due", "job", "status", "paid_at"]);
  const missingColumns = ["vendor", "amount"].filter((k) => col[k] === undefined).map((k) => (k === "vendor" ? "Vendor" : "Amount"));
  const at = (r: string[], k: string) => (col[k] === undefined ? "" : (r[col[k]] ?? "").trim());
  const rows = table.slice(1).map((r, i) => {
    const errors: string[] = [];
    const notes: string[] = [];
    const vendor = at(r, "vendor");
    const amount = parseAmount(at(r, "amount"));
    const dueRaw = at(r, "due");
    const due = parseDate(dueRaw);
    const paidAt = parseDate(at(r, "paid_at"));
    if (!vendor) errors.push("No vendor");
    if (amount === null) errors.push("Amount is not a number");
    else if (amount <= 0) errors.push("Amount must be above zero");
    if (dueRaw && !due) errors.push(`Date "${dueRaw}" not understood`);
    if (errors.length) return { line: i + 2, row: null, errors, notes };
    const paid = isPaidWord(at(r, "status")) || Boolean(paidAt);
    if (!dueRaw) notes.push("No due date");
    return { line: i + 2, row: { vendor, description: at(r, "description"), amount: amount as number, due_date: due, job: at(r, "job"), paid, paid_at: paid ? paidAt : null }, errors, notes };
  });
  return { rows, missingColumns, headers };
}

export function parseInvoices(table: string[][]): Parsed<InvoiceRow> {
  const headers = table[0] ?? [];
  const col = columns(headers, ["invoice", "job", "subtotal", "hst", "total", "holdback", "issued", "due", "status", "paid_at"]);
  const missingColumns: string[] = [];
  if (col.invoice === undefined) missingColumns.push("Invoice number");
  if (col.job === undefined) missingColumns.push("Job");
  if (col.subtotal === undefined && col.total === undefined) missingColumns.push("Subtotal or Total");
  const at = (r: string[], k: string) => (col[k] === undefined ? "" : (r[col[k]] ?? "").trim());
  const today = new Date().toISOString().slice(0, 10);
  const rows = table.slice(1).map((r, i) => {
    const errors: string[] = [];
    const notes: string[] = [];
    const number = at(r, "invoice");
    const job = at(r, "job");
    let sub = parseAmount(at(r, "subtotal"));
    let hst = parseAmount(at(r, "hst"));
    const total = parseAmount(at(r, "total"));
    if (!number) errors.push("No invoice number");
    if (!job) errors.push("No job (every invoice belongs to a job)");
    if (sub === null && total === null) errors.push("No amount");
    if (sub === null && total !== null) {
      if (hst !== null) sub = Math.round((total - hst) * 100) / 100;
      else {
        sub = Math.round((total / 1.13) * 100) / 100;
        hst = Math.round((total - sub) * 100) / 100;
        notes.push("HST worked out at 13% from the total");
      }
    }
    const issuedRaw = at(r, "issued");
    const issued = issuedRaw ? parseDate(issuedRaw) : today;
    if (issuedRaw && !issued) errors.push(`Date "${issuedRaw}" not understood`);
    const dueRaw = at(r, "due");
    const due = parseDate(dueRaw);
    if (dueRaw && !due) errors.push(`Date "${dueRaw}" not understood`);
    if (sub !== null && sub <= 0) errors.push("Amount must be above zero");
    if (errors.length) return { line: i + 2, row: null, errors, notes };
    const paidAt = parseDate(at(r, "paid_at"));
    const paid = isPaidWord(at(r, "status")) || Boolean(paidAt);
    return {
      line: i + 2,
      row: { invoice_number: number, job, subtotal: sub as number, hst_amount: hst ?? 0, holdback_amount: parseAmount(at(r, "holdback")) ?? 0, issued_at: issued as string, due_at: due, paid, paid_at: paid ? paidAt : null },
      errors,
      notes,
    };
  });
  return { rows, missingColumns, headers };
}

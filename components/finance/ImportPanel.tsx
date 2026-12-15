"use client";

import { useRef, useState, useTransition } from "react";
import { importBills, importInvoices, type ImportResult } from "@/app/(owner)/finance/actions";
import { parseBills, parseCsv, parseInvoices, type BillRow, type InvoiceRow, type Parsed } from "@/lib/csvImport";
import { fmt } from "@/lib/format";

type Kind = "bills" | "invoices";

// Bring bills or invoices in from a spreadsheet saved as CSV (QuickBooks and Excel both export it).
// The file is read here and shown first; nothing is saved until Import is pressed.
export function ImportPanel() {
  const [kind, setKind] = useState<Kind>("bills");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<Parsed<BillRow> | Parsed<InvoiceRow> | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setParsed(null);
    setResult(null);
    setError(null);
    setFileName("");
    if (fileRef.current) fileRef.current.value = "";
  };

  async function onFile(f: File | undefined) {
    setResult(null);
    setError(null);
    setParsed(null);
    if (!f) return;
    setFileName(f.name);
    if (/\.xlsx?$/i.test(f.name)) return setError("Save the spreadsheet as CSV first (File, Save As, CSV), then choose it here.");
    const table = parseCsv(await f.text());
    if (table.length < 2) return setError("That file has no rows under the column names.");
    setParsed(kind === "bills" ? parseBills(table) : parseInvoices(table));
  }

  const good = (parsed?.rows ?? []).filter((r) => r.row);
  const bad = (parsed?.rows ?? []).filter((r) => !r.row);
  const total = good.reduce((s, r) => s + (kind === "bills" ? (r.row as BillRow).amount : (r.row as InvoiceRow).subtotal + (r.row as InvoiceRow).hst_amount), 0);

  const run = () =>
    start(async () => {
      setError(null);
      try {
        const rows = good.map((r) => r.row);
        setResult(kind === "bills" ? await importBills(rows as BillRow[]) : await importInvoices(rows as InvoiceRow[]));
        setParsed(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Import failed");
      }
    });

  return (
    <section className="cc-card cc-in" style={{ marginBottom: 16, display: "grid", gap: 10 }}>
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)" }}>Import from a spreadsheet</h3>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {(["bills", "invoices"] as const).map((k) => (
          <button key={k} type="button" className={`cc-btn sm ${kind === k ? "" : "ghost"}`} onClick={() => { setKind(k); reset(); }}>
            {k === "bills" ? "Bills (payables)" : "Invoices (receivables)"}
          </button>
        ))}
        <a className="cc-btn ghost sm" href={`/templates/${kind}-template.csv`} download>Download a sample file</a>
      </div>
      <div style={{ color: "var(--mute)", fontSize: 12.5 }}>
        {kind === "bills"
          ? "Needs Vendor and Amount. Optional: Due date, Job (number or name), Description, Status (Paid or Unpaid)."
          : "Needs Invoice number, Job, and Subtotal or Total. Optional: HST, Holdback, Issue date, Due date, Status."}{" "}
        From QuickBooks, run the bills or invoices report and Export to CSV. Column names are matched for you, and nothing is saved until you press Import. Rows already in the app are skipped.
      </div>
      <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} style={{ fontSize: 13 }} aria-label="Choose a CSV file" />

      {error && <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>}

      {parsed && parsed.missingColumns.length > 0 && (
        <div style={{ color: "var(--red)", fontSize: 13 }}>
          {fileName}: no column found for {parsed.missingColumns.join(", ")}. Columns in your file: {parsed.headers.join(", ")}.
        </div>
      )}

      {parsed && parsed.missingColumns.length === 0 && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ fontSize: 13 }}>
            <b>{good.length} ready</b> · {fmt(total)}
            {bad.length > 0 && <span style={{ color: "var(--amber)" }}> · {bad.length} with problems (left out)</span>}
          </div>
          <div style={{ maxHeight: 260, overflow: "auto", border: "1px solid var(--line)", borderRadius: 10 }}>
            <table style={{ width: "100%", fontSize: 12.5, borderCollapse: "collapse" }}>
              <tbody>
                {parsed.rows.slice(0, 60).map((r, i) => (
                  <tr key={r.line} className="cc-in" style={{ "--i": Math.min(i, 8), borderTop: i ? "1px solid var(--line)" : undefined } as React.CSSProperties}>
                    <td style={{ padding: "6px 8px", color: "var(--mute)" }}>{r.line}</td>
                    {r.row ? (
                      <>
                        <td style={{ padding: "6px 8px" }}>{kind === "bills" ? (r.row as BillRow).vendor : (r.row as InvoiceRow).invoice_number}</td>
                        <td style={{ padding: "6px 8px", color: "var(--mute)" }}>{(r.row as BillRow | InvoiceRow).job || "overhead"}</td>
                        <td className="mono" style={{ padding: "6px 8px", textAlign: "right" }}>
                          {fmt(kind === "bills" ? (r.row as BillRow).amount : (r.row as InvoiceRow).subtotal + (r.row as InvoiceRow).hst_amount)}
                        </td>
                        <td style={{ padding: "6px 8px", color: "var(--mute)" }}>{(r.row as BillRow | InvoiceRow).paid ? "paid" : "open"}{r.notes.length ? ` · ${r.notes.join(", ")}` : ""}</td>
                      </>
                    ) : (
                      <td colSpan={4} style={{ padding: "6px 8px", color: "var(--red)" }}>{r.errors.join("; ")}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {parsed.rows.length > 60 && <div style={{ color: "var(--mute)", fontSize: 12 }}>Showing the first 60 of {parsed.rows.length} rows. All ready rows are imported.</div>}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="cc-btn lime sm" disabled={pending || good.length === 0} onClick={run}>
              {pending ? "Importing…" : `Import ${good.length} ${kind}`}
            </button>
            <button type="button" className="cc-btn ghost sm" disabled={pending} onClick={reset}>Cancel</button>
          </div>
        </div>
      )}

      {result && (
        <div style={{ fontSize: 13, display: "grid", gap: 4 }}>
          <b>
            Added {result.added} {kind}
            {result.skipped ? ` · ${result.skipped} already there` : ""}
          </b>
          {result.noJob.length > 0 && <div style={{ color: "var(--amber)" }}>Job not found, saved as overhead: {result.noJob.join(", ")}. Code them on the Finance page.</div>}
          {result.rejected.length > 0 && <div style={{ color: "var(--red)" }}>Not added: {result.rejected.slice(0, 8).join("; ")}{result.rejected.length > 8 ? "…" : ""}</div>}
          <button type="button" className="cc-btn ghost sm" style={{ justifySelf: "start" }} onClick={reset}>Import another file</button>
        </div>
      )}
    </section>
  );
}

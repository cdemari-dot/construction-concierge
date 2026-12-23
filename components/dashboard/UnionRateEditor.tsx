"use client";

import { useState, useTransition } from "react";
import { deleteUnionRate, saveUnionRate } from "@/app/(owner)/union-rates/actions";
import { CLASSIFICATIONS_BY_LOCAL, CLASSIFICATION_LABELS } from "@/lib/union/rates";
import type { UnionRateSchedule } from "@/lib/types/database";

const inputStyle: React.CSSProperties = {
  background: "var(--panel)",
  border: "1px solid var(--line2)",
  borderRadius: 10,
  color: "var(--text)",
  padding: "7px 8px",
  fontSize: 13,
  width: "100%",
  minWidth: 0,
};

export function UnionRateEditor({ rows }: { rows: UnionRateSchedule[] }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <AddUnionRateForm />
      {(["506", "183"] as const).map((local) => (
        <section key={local} className="cc-card">
          <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 8 }}>
            LiUNA Local {local}
          </h3>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ color: "var(--mute)", textAlign: "left" }}>
                  <th style={{ padding: "6px 4px" }}>Classification</th>
                  <th style={{ padding: "6px 4px" }}>From</th>
                  <th style={{ padding: "6px 4px" }}>To</th>
                  <th style={{ padding: "6px 4px" }}>Base</th>
                  <th style={{ padding: "6px 4px" }}>Total Package</th>
                  <th style={{ padding: "6px 4px" }}>Night +</th>
                  <th style={{ padding: "6px 4px" }}>Late night +</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((r) => r.union_local === local)
                  .map((r) => (
                    <RateRow key={r.id} row={r} />
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function RateRow({ row }: { row: UnionRateSchedule }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  return (
    <tr style={{ borderTop: "1px solid var(--line)" }}>
      <td colSpan={8} style={{ padding: "8px 0" }}>
        <form
          style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 0.7fr 0.9fr 0.7fr 0.8fr auto", gap: 6, alignItems: "center" }}
          action={(fd) =>
            startTransition(async () => {
              setError(null);
              try {
                await saveUnionRate(fd);
                setSaved(true);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Failed");
              }
            })
          }
        >
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="union_local" value={row.union_local} />
          <input type="hidden" name="classification" value={row.classification} />
          <div>
            <b>{row.classification_label}</b>
            {error && <div style={{ color: "var(--red)", fontSize: 11.5 }}>{error}</div>}
            {saved && <div style={{ color: "var(--lime)", fontSize: 11.5 }}>Saved</div>}
          </div>
          <input name="effective_from" type="date" defaultValue={row.effective_from} style={inputStyle} />
          <input name="effective_to" type="date" defaultValue={row.effective_to} style={inputStyle} />
          <input name="base_wage" type="number" step="0.01" min="0" defaultValue={Number(row.base_wage)} style={inputStyle} />
          <input name="total_package" type="number" step="0.01" min="0" defaultValue={Number(row.total_package)} style={inputStyle} />
          <input name="night_package_addon" type="number" step="0.01" min="0" defaultValue={Number(row.night_package_addon)} style={inputStyle} />
          <input
            name="late_night_package_addon"
            type="number"
            step="0.01"
            min="0"
            defaultValue={row.late_night_package_addon == null ? "" : Number(row.late_night_package_addon)}
            placeholder="—"
            style={inputStyle}
          />
          <div style={{ display: "flex", gap: 4 }}>
            <button className="cc-btn sm" type="submit" disabled={pending}>
              Save
            </button>
            <button
              className="cc-btn ghost sm"
              type="button"
              disabled={pending}
              onClick={() => {
                if (!window.confirm("Remove this schedule row?")) return;
                startTransition(async () => {
                  setError(null);
                  try {
                    await deleteUnionRate(row.id);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Failed");
                  }
                });
              }}
            >
              ✕
            </button>
          </div>
        </form>
      </td>
    </tr>
  );
}

function AddUnionRateForm() {
  const [local, setLocal] = useState<"183" | "506">("506");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const classes = CLASSIFICATIONS_BY_LOCAL[local];

  return (
    <form
      className="cc-card"
      style={{ display: "grid", gap: 8 }}
      action={(fd) =>
        startTransition(async () => {
          setError(null);
          try {
            await saveUnionRate(fd);
            (document.getElementById("add-union-rate") as HTMLFormElement)?.reset();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Failed");
          }
        })
      }
      id="add-union-rate"
    >
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--mute)" }}>Add a future schedule row</h3>
      {error && <div style={{ color: "var(--red)", fontSize: 12.5 }}>{error}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr 1fr", gap: 8 }}>
        <select name="union_local" value={local} onChange={(e) => setLocal(e.target.value as "183" | "506")} style={inputStyle}>
          <option value="506">Local 506</option>
          <option value="183">Local 183</option>
        </select>
        <select name="classification" defaultValue="journeyperson" style={inputStyle}>
          {classes.map((c) => (
            <option key={c} value={c}>
              {CLASSIFICATION_LABELS[c]}
            </option>
          ))}
        </select>
        <input name="effective_from" type="date" required style={inputStyle} />
        <input name="effective_to" type="date" required style={inputStyle} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
        <input name="base_wage" type="number" step="0.01" min="0" placeholder="Base wage" required style={inputStyle} />
        <input name="total_package" type="number" step="0.01" min="0" placeholder="Total Package" required style={inputStyle} />
        <input name="night_package_addon" type="number" step="0.01" min="0" placeholder="Night premium +" required style={inputStyle} defaultValue={local === "506" ? 5.5 : 4.95} />
        <input name="late_night_package_addon" type="number" step="0.01" min="0" placeholder="Late night +" style={inputStyle} defaultValue={local === "506" ? 6.05 : ""} />
      </div>
      <button className="cc-btn lime" type="submit" disabled={pending} style={{ justifySelf: "start" }}>
        {pending ? "Saving…" : "Add schedule"}
      </button>
    </form>
  );
}

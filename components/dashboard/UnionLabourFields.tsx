"use client";

import { CLASSIFICATIONS_BY_LOCAL, CLASSIFICATION_LABELS, DEFAULT_CLASSIFICATION, type LabourSource, type UnionLocal, type UnionRateRow } from "@/lib/union/rates";
import { moneyHr } from "@/lib/union/fromDb";
import { liveUnionPackages } from "@/lib/union/teamRate";
import { todayToronto } from "@/lib/today";

const inputStyle: React.CSSProperties = {
  background: "var(--panel)",
  border: "1px solid var(--line2)",
  borderRadius: 10,
  color: "var(--text)",
  padding: "9px 10px",
  fontSize: 14,
  width: "100%",
  minWidth: 0,
};

export function UnionLabourFields({
  source,
  local,
  classification,
  onSource,
  onLocal,
  onClassification,
  schedules,
  allowInherit,
  inheritLabel,
}: {
  source: LabourSource | "";
  local: UnionLocal;
  classification: string;
  onSource: (v: LabourSource | "") => void;
  onLocal: (v: UnionLocal) => void;
  onClassification: (v: string) => void;
  schedules: UnionRateRow[];
  allowInherit?: boolean;
  inheritLabel?: string;
}) {
  const today = todayToronto();
  const classes = CLASSIFICATIONS_BY_LOCAL[local];
  const live = source === "union" ? liveUnionPackages(schedules, local, classification || DEFAULT_CLASSIFICATION, today) : null;

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
        Labour
        <select
          value={source}
          onChange={(e) => onSource(e.target.value as LabourSource | "")}
          style={inputStyle}
        >
          {allowInherit && <option value="">{inheritLabel ?? "Use each worker's Team setting"}</option>}
          <option value="non_union">Non-union</option>
          <option value="union">Union (LiUNA)</option>
        </select>
      </label>
      {source === "union" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
              Local
              <select value={local} onChange={(e) => onLocal(e.target.value as UnionLocal)} style={inputStyle}>
                <option value="506">LiUNA Local 506 (Toronto / GTA)</option>
                <option value="183">LiUNA Local 183 (East / Cobourg)</option>
              </select>
            </label>
            <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
              Classification
              <select value={classification} onChange={(e) => onClassification(e.target.value)} style={inputStyle}>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {CLASSIFICATION_LABELS[c] ?? c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {live ? (
            <div style={{ fontSize: 12.5, color: "var(--text)" }}>
              Live Total Package today: Day <b className="mono">{moneyHr(live.day)}</b>
              {" · "}Night <b className="mono">{moneyHr(live.night)}</b>
              {live.lateNight != null && (
                <>
                  {" · "}9 p.m. Sun–Thu <b className="mono">{moneyHr(live.lateNight)}</b>
                </>
              )}
              <div style={{ color: "var(--mute)", fontSize: 11.5, marginTop: 2 }}>
                Picked from the {live.effective_from}–{live.effective_to} schedule. Night is detected from clock-in time.
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: "var(--amber)" }}>No schedule row covers today for this local and classification. Add one on Union rates.</div>
          )}
        </>
      )}
    </div>
  );
}

export function UnionHourlyRateField({
  source,
  local,
  classification,
  schedules,
  rateText,
  onRateText,
  name = "hourly_rate",
}: {
  source: LabourSource | "";
  local: UnionLocal;
  classification: string;
  schedules: UnionRateRow[];
  rateText: string;
  onRateText?: (v: string) => void;
  name?: string;
}) {
  const live = source === "union" ? liveUnionPackages(schedules, local, classification || DEFAULT_CLASSIFICATION) : null;
  const unionValue = live ? live.day.toFixed(2) : "";

  if (source === "union") {
    return (
      <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
        Hourly cost to you, $/hr (LiUNA Day Total Package — filled from the schedule, only Owner/PM can see this)
        <input
          name={name}
          type="number"
          min="0"
          step="0.01"
          readOnly
          value={unionValue}
          placeholder="Select local and classification"
          style={{ ...inputStyle, color: "var(--text)" }}
        />
        {live && (
          <span style={{ fontSize: 12.5, color: "var(--text)" }}>
            Night shift <b className="mono">{moneyHr(live.night)}</b>
            {live.lateNight != null && (
              <>
                {" · "}9 p.m. Sun–Thu <b className="mono">{moneyHr(live.lateNight)}</b>
              </>
            )}
          </span>
        )}
      </label>
    );
  }

  return (
    <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
      Hourly cost to you, $/hr (wage plus payroll burden — only Owner/PM can see this)
      <input
        name={name}
        type="number"
        min="0"
        step="0.01"
        placeholder="e.g. 48.50"
        value={onRateText ? rateText : undefined}
        defaultValue={onRateText ? undefined : rateText}
        onChange={onRateText ? (e) => onRateText(e.target.value) : undefined}
        style={inputStyle}
      />
    </label>
  );
}

export function ShiftTypeSelect({
  value,
  onChange,
  disabled,
}: {
  value: "auto" | "day" | "night";
  onChange: (v: "auto" | "day" | "night") => void;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as "auto" | "day" | "night")}
      aria-label="Day or night shift"
      style={{ ...inputStyle, width: "auto", padding: "5px 8px", fontSize: 12.5 }}
    >
      <option value="auto">Shift: auto</option>
      <option value="day">Day shift</option>
      <option value="night">Night shift</option>
    </select>
  );
}

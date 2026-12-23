"use client";

import { useState } from "react";
import { CLASSIFICATIONS_BY_LOCAL, CLASSIFICATION_LABELS, DEFAULT_CLASSIFICATION, type LabourSource, type UnionLocal, type UnionRateRow } from "@/lib/union/rates";
import { moneyHr } from "@/lib/union/fromDb";
import { liveUnionPackages, rateTextForLabourSelection } from "@/lib/union/teamRate";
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

export function useEmployeeLabour({
  schedules,
  initialSource = "non_union",
  initialLocal = "506",
  initialClassification = DEFAULT_CLASSIFICATION,
  initialManualRate = "",
}: {
  schedules: UnionRateRow[];
  initialSource?: LabourSource;
  initialLocal?: UnionLocal;
  initialClassification?: string;
  initialManualRate?: string;
}) {
  const [source, setSource] = useState<LabourSource>(initialSource);
  const [local, setLocal] = useState<UnionLocal>(initialLocal);
  const [classification, setClassification] = useState(initialClassification || DEFAULT_CLASSIFICATION);
  const [manualRate, setManualRate] = useState(initialManualRate);

  const live = source === "union" ? liveUnionPackages(schedules, local, classification || DEFAULT_CLASSIFICATION) : null;
  const rateText = rateTextForLabourSelection({
    labour_source: source,
    union_local: local,
    union_classification: classification,
    manual_rate_text: manualRate,
    schedules,
  });

  function chooseLocal(next: UnionLocal) {
    setLocal(next);
    setClassification(DEFAULT_CLASSIFICATION);
  }

  function reset(next?: { source?: LabourSource; local?: UnionLocal; classification?: string; manualRate?: string }) {
    setSource(next?.source ?? "non_union");
    setLocal(next?.local ?? "506");
    setClassification(next?.classification ?? DEFAULT_CLASSIFICATION);
    setManualRate(next?.manualRate ?? "");
  }

  return {
    source,
    local,
    classification,
    manualRate,
    rateText,
    live,
    setSource,
    setLocal: chooseLocal,
    setClassification,
    setManualRate,
    reset,
  };
}

export function LabourSourceRadios({
  name,
  source,
  onSource,
}: {
  name: string;
  source: LabourSource;
  onSource: (v: LabourSource) => void;
}) {
  return (
    <fieldset style={{ border: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
      <legend style={{ fontSize: 11.5, color: "var(--mute)", padding: 0 }}>Unionized or Non-Union</legend>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <label
          style={{
            ...inputStyle,
            display: "flex",
            alignItems: "center",
            gap: 8,
            cursor: "pointer",
            width: "auto",
            flex: "1 1 140px",
            borderColor: source === "non_union" ? "var(--lime)" : "var(--line2)",
          }}
        >
          <input
            type="radio"
            name={name}
            value="non_union"
            checked={source === "non_union"}
            onChange={() => onSource("non_union")}
          />
          Non-Union
        </label>
        <label
          style={{
            ...inputStyle,
            display: "flex",
            alignItems: "center",
            gap: 8,
            cursor: "pointer",
            width: "auto",
            flex: "1 1 140px",
            borderColor: source === "union" ? "var(--lime)" : "var(--line2)",
          }}
        >
          <input
            type="radio"
            name={name}
            value="union"
            checked={source === "union"}
            onChange={() => onSource("union")}
          />
          Unionized
        </label>
      </div>
    </fieldset>
  );
}

export function UnionChoiceFields({
  local,
  classification,
  onLocal,
  onClassification,
  schedules,
}: {
  local: UnionLocal;
  classification: string;
  onLocal: (v: UnionLocal) => void;
  onClassification: (v: string) => void;
  schedules: UnionRateRow[];
}) {
  const today = todayToronto();
  const classes = CLASSIFICATIONS_BY_LOCAL[local];
  const live = liveUnionPackages(schedules, local, classification || DEFAULT_CLASSIFICATION, today);

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
          Which union
          <select value={local} onChange={(e) => onLocal(e.target.value as UnionLocal)} style={inputStyle}>
            <option value="506">LiUNA Local 506 (Toronto / GTA)</option>
            <option value="183">LiUNA Local 183 (East / Cobourg)</option>
          </select>
        </label>
        <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
          Classification
          <select
            value={classes.includes(classification) ? classification : DEFAULT_CLASSIFICATION}
            onChange={(e) => onClassification(e.target.value)}
            style={inputStyle}
          >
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
    </div>
  );
}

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
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {allowInherit ? (
        <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
          Labour
          <select
            value={source}
            onChange={(e) => onSource(e.target.value as LabourSource | "")}
            style={inputStyle}
          >
            <option value="">{inheritLabel ?? "Use each worker's Team setting"}</option>
            <option value="non_union">Non-Union</option>
            <option value="union">Unionized (LiUNA)</option>
          </select>
        </label>
      ) : (
        <LabourSourceRadios
          name="labour_source_choice"
          source={source === "union" ? "union" : "non_union"}
          onSource={onSource}
        />
      )}
      {source === "union" && (
        <UnionChoiceFields
          local={local}
          classification={classification}
          onLocal={onLocal}
          onClassification={onClassification}
          schedules={schedules}
        />
      )}
    </div>
  );
}

export function UnionHourlyRateField({
  source,
  live,
  rateText,
  onRateText,
  name = "hourly_rate",
}: {
  source: LabourSource | "";
  live: { day: number; night: number; lateNight: number | null } | null;
  rateText: string;
  onRateText?: (v: string) => void;
  name?: string;
}) {
  const unionized = source === "union";

  return (
    <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
      {unionized
        ? "Hourly cost to you, $/hr (LiUNA Day Total Package — filled from the schedule, only Owner/PM can see this)"
        : "Hourly cost to you, $/hr (wage plus payroll burden — only Owner/PM can see this)"}
      <input
        name={name}
        type="number"
        min="0"
        step="0.01"
        readOnly={unionized}
        placeholder={unionized ? "Filled from the LiUNA schedule" : "e.g. 48.50"}
        value={rateText}
        onChange={unionized || !onRateText ? () => undefined : (e) => onRateText(e.target.value)}
        style={{ ...inputStyle, color: "var(--text)" }}
      />
      {unionized && live && (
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

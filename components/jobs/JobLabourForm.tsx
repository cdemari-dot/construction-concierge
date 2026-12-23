"use client";

import { useState, useTransition } from "react";
import { setJobLabourDefault } from "@/app/(owner)/jobs/actions";
import { UnionLabourFields } from "@/components/dashboard/UnionLabourFields";
import { DEFAULT_CLASSIFICATION, type LabourSource, type UnionLocal, type UnionRateRow } from "@/lib/union/rates";

export function JobLabourForm({
  jobId,
  source,
  local,
  classification,
  schedules,
}: {
  jobId: string;
  source: LabourSource | null;
  local: UnionLocal | null;
  classification: string | null;
  schedules: UnionRateRow[];
}) {
  const [labour, setLabour] = useState<LabourSource | "">(source ?? "");
  const [unionLocal, setUnionLocal] = useState<UnionLocal>(local === "183" ? "183" : "506");
  const [cls, setCls] = useState(classification || DEFAULT_CLASSIFICATION);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="cc-card" style={{ marginBottom: 20, display: "grid", gap: 8 }}>
      <div style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)" }}>Labour on this job</div>
      <div style={{ fontSize: 13, color: "var(--mute)" }}>
        Leave this on the worker setting, or default the whole job to non-union or LiUNA. Shift Day/Night still comes from clock-in time unless someone overrides it.
      </div>
      <UnionLabourFields
        source={labour}
        local={unionLocal}
        classification={cls}
        onSource={setLabour}
        onLocal={(v) => {
          setUnionLocal(v);
          setCls(DEFAULT_CLASSIFICATION);
        }}
        onClassification={setCls}
        schedules={schedules}
        allowInherit
      />
      <button
        className="cc-btn sm"
        type="button"
        disabled={pending}
        style={{ justifySelf: "start" }}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            try {
              await setJobLabourDefault(jobId, {
                labour_source: labour === "" ? null : labour,
                union_local: labour === "union" ? unionLocal : null,
                union_classification: labour === "union" ? cls : null,
              });
              setSaved(true);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Not saved");
            }
          })
        }
      >
        {saved ? "Saved" : "Save job labour"}
      </button>
      {error && <span style={{ color: "var(--red)", fontSize: 13 }}>{error}</span>}
    </div>
  );
}

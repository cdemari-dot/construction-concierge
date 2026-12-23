"use client";

import { useState } from "react";
import { UnionLabourFields } from "@/components/dashboard/UnionLabourFields";
import { DEFAULT_CLASSIFICATION, type LabourSource, type UnionLocal, type UnionRateRow } from "@/lib/union/rates";

export function NewJobLabourFields({ schedules }: { schedules: UnionRateRow[] }) {
  const [source, setSource] = useState<LabourSource | "">("");
  const [local, setLocal] = useState<UnionLocal>("506");
  const [classification, setClassification] = useState(DEFAULT_CLASSIFICATION);

  return (
    <div>
      <input type="hidden" name="default_labour_source" value={source} />
      <input type="hidden" name="default_union_local" value={local} />
      <input type="hidden" name="default_union_classification" value={classification} />
      <UnionLabourFields
        source={source}
        local={local}
        classification={classification}
        onSource={setSource}
        onLocal={(v) => {
          setLocal(v);
          setClassification(DEFAULT_CLASSIFICATION);
        }}
        onClassification={setClassification}
        schedules={schedules}
        allowInherit
      />
    </div>
  );
}

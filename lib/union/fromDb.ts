import type { UnionRateSchedule } from "@/lib/types/database";
import type { UnionRateRow } from "./rates";
import { isUnionLocal } from "./rates";

function ymd(value: string): string {
  return String(value).slice(0, 10);
}

export function scheduleFromDb(row: UnionRateSchedule): UnionRateRow | null {
  if (!isUnionLocal(row.union_local)) return null;
  return {
    union_local: row.union_local,
    classification: row.classification,
    classification_label: row.classification_label,
    effective_from: ymd(row.effective_from),
    effective_to: ymd(row.effective_to),
    base_wage: Number(row.base_wage),
    total_package: Number(row.total_package),
    night_package_addon: Number(row.night_package_addon),
    late_night_package_addon: row.late_night_package_addon == null ? null : Number(row.late_night_package_addon),
  };
}

export function schedulesFromDb(rows: UnionRateSchedule[] | null | undefined): UnionRateRow[] {
  return (rows ?? []).map(scheduleFromDb).filter((r): r is UnionRateRow => r != null);
}

export function moneyHr(n: number): string {
  return `$${n.toFixed(2)}/hr`;
}

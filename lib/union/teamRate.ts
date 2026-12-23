// Team add/edit/invite: resolve the live LiUNA Total Package so the hourly
// rate field can auto-fill, and build the pay_rates row written on save.

import { todayToronto } from "../today";
import {
  DEFAULT_CLASSIFICATION,
  isLabourSource,
  isUnionLocal,
  liveDayNightPackages,
  OFFICIAL_UNION_RATES,
  pickSchedule,
  type LabourSource,
  type UnionLocal,
  type UnionRateRow,
} from "./rates";

export interface LiveUnionPackages {
  day: number;
  night: number;
  lateNight: number | null;
  effective_from: string;
  effective_to: string;
}

export interface PayRateWrite {
  hourly_rate: number | null;
  labour_source: LabourSource;
  union_local: UnionLocal | null;
  union_classification: string;
}

export function schedulesOrOfficial(rows: UnionRateRow[] | null | undefined): UnionRateRow[] {
  return rows && rows.length > 0 ? rows : OFFICIAL_UNION_RATES;
}

export function liveUnionPackages(
  schedules: UnionRateRow[] | null | undefined,
  local: UnionLocal,
  classification: string,
  workDate: string = todayToronto(),
): LiveUnionPackages | null {
  const rows = schedulesOrOfficial(schedules);
  const cls = classification || DEFAULT_CLASSIFICATION;
  const row =
    pickSchedule(rows, local, cls, workDate) ??
    (rows === OFFICIAL_UNION_RATES ? null : pickSchedule(OFFICIAL_UNION_RATES, local, cls, workDate));
  if (!row) return null;
  return {
    ...liveDayNightPackages(row),
    effective_from: row.effective_from,
    effective_to: row.effective_to,
  };
}

export function displayedHourlyRate(opts: {
  labour_source: string;
  union_local: string | null;
  union_classification: string;
  hourly_rate: number | null;
  schedules: UnionRateRow[] | null | undefined;
  workDate?: string;
}): number | null {
  if (opts.labour_source === "union" && isUnionLocal(opts.union_local)) {
    return liveUnionPackages(opts.schedules, opts.union_local, opts.union_classification, opts.workDate)?.day ?? null;
  }
  return opts.hourly_rate;
}

// The value that belongs in the hourly-rate input. Unionized ignores whatever
// was typed (including a leftover 28) and writes today's Day Total Package.
export function rateTextForLabourSelection(opts: {
  labour_source: string;
  union_local: string | null;
  union_classification: string;
  manual_rate_text: string;
  schedules: UnionRateRow[] | null | undefined;
  workDate?: string;
}): string {
  if (opts.labour_source === "union" && isUnionLocal(opts.union_local)) {
    const day = liveUnionPackages(opts.schedules, opts.union_local, opts.union_classification, opts.workDate)?.day;
    return day == null ? "" : day.toFixed(2);
  }
  return opts.manual_rate_text;
}

export function buildPayRateWrite(opts: {
  labour_source: string;
  union_local: string | null;
  union_classification: string;
  hourly_rate: number | null;
  schedules: UnionRateRow[] | null | undefined;
  workDate?: string;
}): PayRateWrite {
  if (!isLabourSource(opts.labour_source)) throw new Error("Pick non-union or union labour.");
  const classification = opts.union_classification || DEFAULT_CLASSIFICATION;

  if (opts.labour_source === "union") {
    if (!isUnionLocal(opts.union_local)) throw new Error("Pick LiUNA Local 506 or Local 183.");
    const live = liveUnionPackages(opts.schedules, opts.union_local, classification, opts.workDate);
    if (!live) throw new Error("No LiUNA Total Package covers today for this local and classification.");
    return {
      hourly_rate: live.day,
      labour_source: "union",
      union_local: opts.union_local,
      union_classification: classification,
    };
  }

  if (opts.hourly_rate != null && (!Number.isFinite(opts.hourly_rate) || opts.hourly_rate < 0)) {
    throw new Error("Enter a valid hourly rate");
  }
  return {
    hourly_rate: opts.hourly_rate,
    labour_source: "non_union",
    union_local: null,
    union_classification: classification,
  };
}

// LiUNA Local 183 / 506 demolition labour rates (OADC–LIUNA, May 1 2025 – April 30 2028).
// Total Package = base wage + 10% vacation/holiday pay + benefits/pension/training,
// plus the night-shift premium (and 10% vacation pay on that premium).

export type UnionLocal = "183" | "506";
export type LabourSource = "non_union" | "union";
export type ShiftType = "auto" | "day" | "night";
export type ShiftKind = "day" | "night" | "late_night";

export const UNION_LOCALS: UnionLocal[] = ["506", "183"];

export const CLASSIFICATION_LABELS: Record<string, string> = {
  journeyperson: "Demolition / HAZMAT Worker / Journeyperson",
  truck_driver_torch_1: "Truck / Rock Truck Driver & Torchperson Level 1",
  torch_2: "Torchperson Level 2",
  torch_3: "Torchperson Level 3",
  heavy_equipment_operator: "Heavy Equipment Operator",
  demolition_foreperson: "Demolition Foreperson",
  hazmat_foreperson: "HAZMAT Foreperson",
};

export const CLASSIFICATIONS_BY_LOCAL: Record<UnionLocal, string[]> = {
  "506": [
    "journeyperson",
    "truck_driver_torch_1",
    "torch_2",
    "torch_3",
    "heavy_equipment_operator",
    "demolition_foreperson",
    "hazmat_foreperson",
  ],
  "183": ["journeyperson", "heavy_equipment_operator", "demolition_foreperson", "hazmat_foreperson"],
};

export const DEFAULT_CLASSIFICATION = "journeyperson";

export interface UnionRateRow {
  union_local: UnionLocal;
  classification: string;
  classification_label: string;
  effective_from: string;
  effective_to: string;
  base_wage: number;
  total_package: number;
  night_package_addon: number;
  late_night_package_addon: number | null;
}

const NIGHT_506 = 5.5;
const LATE_NIGHT_506 = 6.05;
const NIGHT_183 = 4.95;

function row(
  union_local: UnionLocal,
  classification: string,
  effective_from: string,
  effective_to: string,
  base_wage: number,
  total_package: number,
): UnionRateRow {
  return {
    union_local,
    classification,
    classification_label: CLASSIFICATION_LABELS[classification] ?? classification,
    effective_from,
    effective_to,
    base_wage,
    total_package,
    night_package_addon: union_local === "506" ? NIGHT_506 : NIGHT_183,
    late_night_package_addon: union_local === "506" ? LATE_NIGHT_506 : null,
  };
}

// Other classifications were published for 2026-05-01 to 2027-04-30. The same
// package is carried across the rest of the agreement so a work date still
// resolves; owners can edit or add year-specific rows.
function carried(
  union_local: UnionLocal,
  classification: string,
  base_wage: number,
  total_package: number,
): UnionRateRow[] {
  return [
    row(union_local, classification, "2025-05-01", "2026-04-30", base_wage, total_package),
    row(union_local, classification, "2026-05-01", "2027-04-30", base_wage, total_package),
    row(union_local, classification, "2027-05-01", "2028-04-30", base_wage, total_package),
  ];
}

export const OFFICIAL_UNION_RATES: UnionRateRow[] = [
  row("506", "journeyperson", "2025-05-01", "2026-04-30", 40.64, 60.69),
  row("506", "journeyperson", "2026-05-01", "2027-04-30", 41.59, 62.19),
  row("506", "journeyperson", "2027-05-01", "2028-04-30", 42.77, 63.94),
  ...carried("506", "truck_driver_torch_1", 44.02, 64.86),
  ...carried("506", "torch_2", 44.44, 65.32),
  ...carried("506", "torch_3", 46.12, 67.17),
  ...carried("506", "heavy_equipment_operator", 46.8, 67.92),
  ...carried("506", "demolition_foreperson", 51.48, 73.07),
  ...carried("506", "hazmat_foreperson", 45.75, 66.76),
  row("183", "journeyperson", "2025-05-01", "2026-04-30", 38.98, 59.65),
  row("183", "journeyperson", "2026-05-01", "2027-04-30", 39.98, 61.15),
  row("183", "journeyperson", "2027-05-01", "2028-04-30", 41.21, 62.9),
  ...carried("183", "heavy_equipment_operator", 45.77, 67.52),
  ...carried("183", "demolition_foreperson", 50.35, 72.56),
  ...carried("183", "hazmat_foreperson", 43.98, 65.55),
];

const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export interface TorontoClock {
  date: string;
  weekday: number;
  minutes: number;
}

export function torontoClock(at: string | Date): TorontoClock {
  const d = typeof at === "string" ? new Date(at) : at;
  const date = d.toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const time = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Toronto",
  });
  const [rawH, rawM] = time.split(":").map(Number);
  const hour = rawH === 24 ? 0 : rawH;
  const weekdayName = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", weekday: "short" }).format(d);
  return { date, weekday: WEEKDAY[weekdayName] ?? 0, minutes: hour * 60 + rawM };
}

function is506LateNight(clock: TorontoClock): boolean {
  // Sunday through Thursday, starting at 9:00 p.m. or later.
  return clock.minutes >= 21 * 60 && clock.weekday >= 0 && clock.weekday <= 4;
}

function is506Night(clock: TorontoClock): boolean {
  // Shifts starting from noon onward.
  return clock.minutes >= 12 * 60;
}

function is183Night(clock: TorontoClock): boolean {
  const after4pm = clock.minutes >= 16 * 60;
  const before6am = clock.minutes < 6 * 60;
  const after9pm = clock.minutes >= 21 * 60;
  const monSat = clock.weekday >= 1 && clock.weekday <= 6;
  const sunFri = clock.weekday === 0 || (clock.weekday >= 1 && clock.weekday <= 5);
  // Master Art. 11.02: 4:00 p.m.–6:00 a.m. Mon–Sat, or 9:00 p.m.–6:00 a.m. Sun–Fri.
  return (monSat && (after4pm || before6am)) || (sunFri && (after9pm || before6am));
}

export function detectShiftKind(local: UnionLocal, clockIn: string | Date, override: ShiftType = "auto"): ShiftKind {
  const clock = torontoClock(clockIn);
  if (override === "day") return "day";
  if (local === "506") {
    if (override === "night") return is506LateNight(clock) ? "late_night" : "night";
    if (is506LateNight(clock)) return "late_night";
    if (is506Night(clock)) return "night";
    return "day";
  }
  if (override === "night") return "night";
  return is183Night(clock) ? "night" : "day";
}

export function pickSchedule(
  rows: UnionRateRow[],
  local: UnionLocal,
  classification: string,
  workDate: string,
): UnionRateRow | null {
  const matches = rows
    .filter(
      (r) =>
        r.union_local === local &&
        r.classification === classification &&
        r.effective_from <= workDate &&
        r.effective_to >= workDate,
    )
    .sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1));
  return matches[0] ?? null;
}

export function packageForShift(schedule: UnionRateRow, kind: ShiftKind): number {
  if (kind === "late_night") return round2(schedule.total_package + (schedule.late_night_package_addon ?? schedule.night_package_addon));
  if (kind === "night") return round2(schedule.total_package + schedule.night_package_addon);
  return round2(schedule.total_package);
}

export function liveDayNightPackages(schedule: UnionRateRow): { day: number; night: number; lateNight: number | null } {
  return {
    day: round2(schedule.total_package),
    night: round2(schedule.total_package + schedule.night_package_addon),
    lateNight: schedule.late_night_package_addon == null ? null : round2(schedule.total_package + schedule.late_night_package_addon),
  };
}

export interface ResolvedUnionRate {
  workDate: string;
  shift: ShiftKind;
  schedule: UnionRateRow;
  hourlyRate: number;
}

export function resolveUnionRate(
  rows: UnionRateRow[],
  local: UnionLocal,
  classification: string,
  clockIn: string | Date,
  override: ShiftType = "auto",
): ResolvedUnionRate | null {
  const clock = torontoClock(clockIn);
  const schedule = pickSchedule(rows, local, classification || DEFAULT_CLASSIFICATION, clock.date);
  if (!schedule) return null;
  const shift = detectShiftKind(local, clockIn, override);
  return { workDate: clock.date, shift, schedule, hourlyRate: packageForShift(schedule, shift) };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isUnionLocal(v: string | null | undefined): v is UnionLocal {
  return v === "183" || v === "506";
}

export function isLabourSource(v: string | null | undefined): v is LabourSource {
  return v === "non_union" || v === "union";
}

export function isShiftType(v: string | null | undefined): v is ShiftType {
  return v === "auto" || v === "day" || v === "night";
}

export function classificationLabel(code: string): string {
  return CLASSIFICATION_LABELS[code] ?? code;
}

export function localLabel(local: UnionLocal): string {
  return local === "506" ? "LiUNA Local 506" : "LiUNA Local 183";
}

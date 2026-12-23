import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectShiftKind,
  liveDayNightPackages,
  OFFICIAL_UNION_RATES,
  pickSchedule,
  resolveUnionRate,
  torontoClock,
} from "./rates";

// Build a UTC instant for a Toronto wall-clock time. December is EST (UTC-5);
// May is EDT (UTC-4). Tests that care about DST pass the matching offset.
function torontoAt(ymd: string, hm: string, offset: "-05:00" | "-04:00"): string {
  return new Date(`${ymd}T${hm}:00${offset}`).toISOString();
}

describe("torontoClock", () => {
  it("reads the Ontario calendar date and weekday, not UTC", () => {
    // 9:30 p.m. Toronto on Sunday 20 Dec 2026 is already Monday in UTC.
    const clock = torontoClock(torontoAt("2026-12-20", "21:30", "-05:00"));
    assert.equal(clock.date, "2026-12-20");
    assert.equal(clock.weekday, 0);
    assert.equal(clock.minutes, 21 * 60 + 30);
  });
});

describe("Local 506 shift detection", () => {
  it("treats a morning clock-in as day shift", () => {
    const at = torontoAt("2026-12-23", "07:00", "-05:00");
    assert.equal(detectShiftKind("506", at), "day");
    const resolved = resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", at);
    assert.equal(resolved?.hourlyRate, 62.19);
    assert.equal(resolved?.shift, "day");
  });

  it("treats a clock-in at noon or later as night with the $5.50 package premium", () => {
    const at = torontoAt("2026-12-23", "12:00", "-05:00");
    assert.equal(detectShiftKind("506", at), "night");
    const resolved = resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", at);
    assert.equal(resolved?.hourlyRate, 67.69);
  });

  it("uses the $6.05 package premium for a 9 p.m. Sunday–Thursday start", () => {
    const sunday = torontoAt("2026-12-20", "21:00", "-05:00");
    assert.equal(detectShiftKind("506", sunday), "late_night");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", sunday)?.hourlyRate, 68.24);

    const thursday = torontoAt("2026-12-24", "21:15", "-05:00");
    assert.equal(detectShiftKind("506", thursday), "late_night");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", thursday)?.hourlyRate, 68.24);
  });

  it("keeps a Friday 9 p.m. start on the regular night premium", () => {
    const friday = torontoAt("2026-12-25", "21:00", "-05:00");
    assert.equal(detectShiftKind("506", friday), "night");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", friday)?.hourlyRate, 67.69);
  });
});

describe("Local 183 shift detection", () => {
  it("treats a weekday afternoon before 4 p.m. as day shift", () => {
    const at = torontoAt("2026-12-23", "15:59", "-05:00");
    assert.equal(detectShiftKind("183", at), "day");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "183", "journeyperson", at)?.hourlyRate, 61.15);
  });

  it("treats a weekday 4 p.m. start as night with the $4.95 package premium", () => {
    const at = torontoAt("2026-12-23", "16:00", "-05:00");
    assert.equal(detectShiftKind("183", at), "night");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "183", "journeyperson", at)?.hourlyRate, 66.1);
  });

  it("treats Sunday 4 p.m. as day and Sunday 9 p.m. as night", () => {
    assert.equal(detectShiftKind("183", torontoAt("2026-12-20", "16:00", "-05:00")), "day");
    assert.equal(detectShiftKind("183", torontoAt("2026-12-20", "21:00", "-05:00")), "night");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "183", "journeyperson", torontoAt("2026-12-20", "21:00", "-05:00"))?.hourlyRate, 66.1);
  });
});

describe("manual Day/Night override", () => {
  it("forces day or night regardless of clock-in time", () => {
    const noon = torontoAt("2026-12-23", "12:30", "-05:00");
    assert.equal(detectShiftKind("506", noon, "day"), "day");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", noon, "day")?.hourlyRate, 62.19);

    const morning = torontoAt("2026-12-23", "07:00", "-05:00");
    assert.equal(detectShiftKind("183", morning, "night"), "night");
    assert.equal(resolveUnionRate(OFFICIAL_UNION_RATES, "183", "journeyperson", morning, "night")?.hourlyRate, 66.1);
  });
});

describe("effective-dated schedules", () => {
  it("picks the May 1 step-up on the work date", () => {
    const before = pickSchedule(OFFICIAL_UNION_RATES, "506", "journeyperson", "2027-04-30");
    const after = pickSchedule(OFFICIAL_UNION_RATES, "506", "journeyperson", "2027-05-01");
    assert.equal(before?.total_package, 62.19);
    assert.equal(after?.total_package, 63.94);

    const dayBefore = resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", torontoAt("2027-04-30", "08:00", "-04:00"));
    const dayAfter = resolveUnionRate(OFFICIAL_UNION_RATES, "506", "journeyperson", torontoAt("2027-05-01", "08:00", "-04:00"));
    assert.equal(dayBefore?.hourlyRate, 62.19);
    assert.equal(dayAfter?.hourlyRate, 63.94);

    const local183Before = resolveUnionRate(OFFICIAL_UNION_RATES, "183", "journeyperson", torontoAt("2026-04-30", "08:00", "-04:00"));
    const local183After = resolveUnionRate(OFFICIAL_UNION_RATES, "183", "journeyperson", torontoAt("2026-05-01", "08:00", "-04:00"));
    assert.equal(local183Before?.hourlyRate, 59.65);
    assert.equal(local183After?.hourlyRate, 61.15);
  });

  it("shows live day and night Total Package rates from the active row", () => {
    const row = pickSchedule(OFFICIAL_UNION_RATES, "506", "journeyperson", "2026-12-23");
    assert.ok(row);
    assert.deepEqual(liveDayNightPackages(row!), { day: 62.19, night: 67.69, lateNight: 68.24 });
  });
});

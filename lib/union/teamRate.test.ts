import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OFFICIAL_UNION_RATES } from "./rates";
import { buildPayRateWrite, displayedHourlyRate, liveUnionPackages, rateTextForLabourSelection, schedulesOrOfficial } from "./teamRate";
import { scheduleFromDb } from "./fromDb";
import type { UnionRateSchedule } from "../types/database";

describe("schedulesOrOfficial", () => {
  it("falls back to the official LiUNA table when the company schedule is empty", () => {
    assert.equal(schedulesOrOfficial([]).length, OFFICIAL_UNION_RATES.length);
    assert.equal(schedulesOrOfficial(null)[0]?.total_package, OFFICIAL_UNION_RATES[0]?.total_package);
  });
});

describe("liveUnionPackages", () => {
  it("auto-fills Local 506 journeyperson Day and Night Total Package for today", () => {
    const live = liveUnionPackages(OFFICIAL_UNION_RATES, "506", "journeyperson", "2026-12-23");
    assert.deepEqual(live, {
      day: 62.19,
      night: 67.69,
      lateNight: 68.24,
      effective_from: "2026-05-01",
      effective_to: "2027-04-30",
    });
  });

  it("auto-fills Local 183 journeyperson Day and Night Total Package for today", () => {
    const live = liveUnionPackages([], "183", "journeyperson", "2026-12-23");
    assert.equal(live?.day, 61.15);
    assert.equal(live?.night, 66.1);
    assert.equal(live?.lateNight, null);
  });

  it("steps up on May 1 without a typed hourly rate", () => {
    assert.equal(liveUnionPackages(OFFICIAL_UNION_RATES, "506", "journeyperson", "2027-04-30")?.day, 62.19);
    assert.equal(liveUnionPackages(OFFICIAL_UNION_RATES, "506", "journeyperson", "2027-05-01")?.day, 63.94);
  });
});

describe("buildPayRateWrite", () => {
  it("persists the current Day Total Package on a new union employee", () => {
    const row = buildPayRateWrite({
      labour_source: "union",
      union_local: "506",
      union_classification: "journeyperson",
      hourly_rate: null,
      schedules: OFFICIAL_UNION_RATES,
      workDate: "2026-12-23",
    });
    assert.deepEqual(row, {
      hourly_rate: 62.19,
      labour_source: "union",
      union_local: "506",
      union_classification: "journeyperson",
    });
  });

  it("keeps a typed hourly rate for non-union labour", () => {
    const row = buildPayRateWrite({
      labour_source: "non_union",
      union_local: "506",
      union_classification: "journeyperson",
      hourly_rate: 48.5,
      schedules: OFFICIAL_UNION_RATES,
      workDate: "2026-12-23",
    });
    assert.equal(row.hourly_rate, 48.5);
    assert.equal(row.labour_source, "non_union");
    assert.equal(row.union_local, null);
  });

  it("rejects a union save with no local", () => {
    assert.throws(
      () =>
        buildPayRateWrite({
          labour_source: "union",
          union_local: null,
          union_classification: "journeyperson",
          hourly_rate: null,
          schedules: OFFICIAL_UNION_RATES,
          workDate: "2026-12-23",
        }),
      /Local 506 or Local 183/,
    );
  });
});

describe("rateTextForLabourSelection", () => {
  it("replaces a typed 28 with the Local 506 Journeyperson Day Total Package as soon as Unionized is chosen", () => {
    assert.equal(
      rateTextForLabourSelection({
        labour_source: "union",
        union_local: "506",
        union_classification: "journeyperson",
        manual_rate_text: "28",
        schedules: OFFICIAL_UNION_RATES,
        workDate: "2026-12-23",
      }),
      "62.19",
    );
  });

  it("updates the hourly rate when the local or classification changes", () => {
    assert.equal(
      rateTextForLabourSelection({
        labour_source: "union",
        union_local: "183",
        union_classification: "journeyperson",
        manual_rate_text: "28",
        schedules: OFFICIAL_UNION_RATES,
        workDate: "2026-12-23",
      }),
      "61.15",
    );
    assert.equal(
      rateTextForLabourSelection({
        labour_source: "union",
        union_local: "506",
        union_classification: "heavy_equipment_operator",
        manual_rate_text: "28",
        schedules: OFFICIAL_UNION_RATES,
        workDate: "2026-12-23",
      }),
      "67.92",
    );
  });

  it("puts the typed rate back when switching from Unionized to Non-Union", () => {
    assert.equal(
      rateTextForLabourSelection({
        labour_source: "non_union",
        union_local: "506",
        union_classification: "journeyperson",
        manual_rate_text: "28",
        schedules: OFFICIAL_UNION_RATES,
        workDate: "2026-12-23",
      }),
      "28",
    );
  });
});

describe("displayedHourlyRate", () => {
  it("shows the live Day package for union workers even when the stored rate is blank", () => {
    assert.equal(
      displayedHourlyRate({
        labour_source: "union",
        union_local: "183",
        union_classification: "journeyperson",
        hourly_rate: null,
        schedules: OFFICIAL_UNION_RATES,
        workDate: "2026-12-23",
      }),
      61.15,
    );
  });

  it("does not keep a stored 28 once the worker is Unionized", () => {
    assert.equal(
      displayedHourlyRate({
        labour_source: "union",
        union_local: "506",
        union_classification: "journeyperson",
        hourly_rate: 28,
        schedules: OFFICIAL_UNION_RATES,
        workDate: "2026-12-23",
      }),
      62.19,
    );
  });

  it("shows the typed rate for non-union workers", () => {
    assert.equal(
      displayedHourlyRate({
        labour_source: "non_union",
        union_local: null,
        union_classification: "journeyperson",
        hourly_rate: 40,
        schedules: OFFICIAL_UNION_RATES,
        workDate: "2026-12-23",
      }),
      40,
    );
  });
});

describe("scheduleFromDb dates", () => {
  it("normalizes timestamp dates so May 1 still matches the work date", () => {
    const row = scheduleFromDb({
      id: "1",
      company_id: "c",
      union_local: "506",
      classification: "journeyperson",
      classification_label: "Journeyperson",
      effective_from: "2027-05-01T00:00:00+00:00",
      effective_to: "2028-04-30T00:00:00+00:00",
      base_wage: 42.77,
      total_package: 63.94,
      night_package_addon: 5.5,
      late_night_package_addon: 6.05,
      updated_at: "2026-12-23T00:00:00Z",
    } as UnionRateSchedule);
    assert.equal(row?.effective_from, "2027-05-01");
    assert.equal(row?.effective_to, "2028-04-30");
    const live = liveUnionPackages(row ? [row] : [], "506", "journeyperson", "2027-05-01");
    assert.equal(live?.day, 63.94);
  });
});

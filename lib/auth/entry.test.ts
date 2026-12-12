import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { foremanSignInPath, kioskLoginNext } from "./entry";

describe("foremanSignInPath", () => {
  it("sends a signed-out field app to the foreman PIN screen", () => {
    assert.equal(foremanSignInPath("/m"), "/crew");
    assert.equal(foremanSignInPath("/m/"), "/crew");
    assert.equal(foremanSignInPath("/m/today"), "/crew");
  });

  it("does not treat office, kiosk, or similar paths as the foreman app", () => {
    for (const path of ["/dashboard", "/finance", "/team", "/jobs", "/login", "/kiosk", "/kiosk/job-1", "/members", "/crew", "/"]) {
      assert.equal(foremanSignInPath(path), null, path);
    }
  });
});

describe("kioskLoginNext", () => {
  it("remembers a crew punch screen for the office login", () => {
    assert.equal(kioskLoginNext("/kiosk"), "/kiosk");
    assert.equal(kioskLoginNext("/kiosk/"), "/kiosk/");
    assert.equal(kioskLoginNext("/kiosk/6f1e3c2a-9b0d-4e7a-8c11-222222222222"), "/kiosk/6f1e3c2a-9b0d-4e7a-8c11-222222222222");
  });

  it("does not remember office routes or the foreman app", () => {
    for (const path of ["/m", "/dashboard", "/login", "/kiosk/job/extra", "/admin"]) {
      assert.equal(kioskLoginNext(path), null, path);
    }
  });
});

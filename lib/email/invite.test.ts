import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { INVITE_SITE, inviteLink, inviteMail } from "./invite";

const base = { fullName: "Sam Rivera", email: "sam@example.com", company: "Demstos", inviterName: "Chris" };

describe("invite mail", () => {
  it("sends a foreman to the Field app password page, not the office dashboard", () => {
    const mail = inviteMail({ ...base, role: "foreman" });
    assert.equal(mail.link, `${INVITE_SITE}/accept-invite`);
    assert.match(mail.subject, /Field app/);
    assert.match(mail.html, /accept-invite/);
    assert.match(mail.html, /login\?next=%2Fm/);
    assert.doesNotMatch(mail.html, /office app/);
  });

  it("sends a kiosk invite to the iPad setup page", () => {
    const mail = inviteMail({ ...base, role: "kiosk" });
    assert.equal(inviteLink("kiosk"), `${INVITE_SITE}/accept-invite?kiosk=1`);
    assert.match(mail.subject, /Crew Punch/);
    assert.match(mail.html, /kiosk=1/);
  });

  it("sends an owner or PM to the office app", () => {
    const mail = inviteMail({ ...base, role: "pm" });
    assert.match(mail.html, /office app/);
    assert.equal(mail.link, `${INVITE_SITE}/accept-invite`);
  });
});

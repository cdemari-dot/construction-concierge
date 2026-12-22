import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { INVITE_SITE, inviteLink, inviteMail, inviteRecipients, senderRefused } from "./invite";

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

  it("sends an estimator to the Site visit app", () => {
    const mail = inviteMail({ ...base, role: "estimator" });
    assert.match(mail.subject, /Site visit app/);
    assert.match(mail.html, /login\?next=%2Fv/);
    assert.match(mail.html, /accept-invite/);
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

  it("copies the person who sent the invite", () => {
    assert.deepEqual(inviteRecipients("sam@example.com", "chris@example.com"), { to: ["sam@example.com"], cc: ["chris@example.com"] });
    assert.deepEqual(inviteRecipients("sam@example.com", "sam@example.com"), { to: ["sam@example.com"], cc: undefined });
  });

  it("treats an unverified Resend sender as a refusal", () => {
    assert.equal(senderRefused(403), true);
    assert.equal(senderRefused(422), true);
    assert.equal(senderRefused(500), false);
  });
});

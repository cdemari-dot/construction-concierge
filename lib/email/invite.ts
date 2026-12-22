import type { UserRole } from "@/lib/types/database";
import { sendEmailResult } from "./send";

// Production site. An invite from a preview still has to open the real app.
export const INVITE_SITE = "https://www.constructionconcierge.ai";

const esc = (v: string) => v.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");

export function inviteLink(role: UserRole | string): string {
  return role === "kiosk" ? `${INVITE_SITE}/accept-invite?kiosk=1` : `${INVITE_SITE}/accept-invite`;
}

// What the invite email says. Foremen are pointed at the Field app, not the office dashboard.
export function inviteMail(input: { role: UserRole | string; fullName: string; email: string; company: string; inviterName: string }): { subject: string; html: string; link: string } {
  const first = input.fullName.trim().split(/\s+/)[0] || "there";
  const link = inviteLink(input.role);
  const company = esc(input.company);
  const who = esc(input.inviterName);
  const email = esc(input.email);
  const hi = `<p>Hi ${esc(first)},</p>`;
  const sign = `<p>${who}<br>${company}</p>`;
  const wrap = (body: string) => `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#222;max-width:560px">${hi}${body}${sign}</div>`;

  if (input.role === "foreman") {
    const signIn = `${INVITE_SITE}/login?next=%2Fm`;
    return {
      subject: `Your Field app for ${input.company}`,
      link,
      html: wrap(
        `<p>${who} invited you to the <b>Field</b> app for ${company}. That is the foreman app on your phone: today's sites, crew, the daily log, extras, T&amp;M tickets and incidents.</p>
<p><a href="${link}">Set your password</a> using <b>${email}</b>.</p>
<p>Then <a href="${signIn}">sign in</a>. On your phone, use Share and Add to Home Screen. The icon is named CC Field.</p>`,
      ),
    };
  }

  if (input.role === "estimator") {
    const signIn = `${INVITE_SITE}/login?next=%2Fv`;
    return {
      subject: `Your Site visit app for ${input.company}`,
      link,
      html: wrap(
        `<p>${who} invited you to the <b>Site visit</b> app for ${company}. Use it on your phone on a walk-through: working hours, bin placement, noise, elevators and more, with photos and notes, then a report to send.</p>
<p><a href="${link}">Set your password</a> using <b>${email}</b>.</p>
<p>Then <a href="${signIn}">sign in</a>. On your phone, use Share and Add to Home Screen. The icon is named CC Visits.</p>`,
      ),
    };
  }

  if (input.role === "kiosk") {
    return {
      subject: `Set up the Crew Punch iPad for ${input.company}`,
      link,
      html: wrap(
        `<p>${who} invited a tablet login for ${company}.</p>
<p>On the iPad, open <a href="${link}">this setup page</a> and enter <b>${email}</b>. A 6-digit login code is created for Crew Punch. Write it down. It is not shown again.</p>`,
      ),
    };
  }

  return {
    subject: `You're invited to ${input.company}`,
    link,
    html: wrap(
      `<p>${who} invited you to ${company} on Construction Concierge.</p>
<p><a href="${link}">Set your password</a> using <b>${email}</b>, then sign in. You'll land in the office app.</p>`,
    ),
  };
}

// Who is mailed. The person who clicked Send is copied unless they are the invitee.
export function inviteRecipients(invitee: string, inviter?: string | null): { to: string[]; cc?: string[] } {
  const cc = inviter && inviter.toLowerCase() !== invitee.toLowerCase() ? [inviter] : undefined;
  return { to: [invitee], cc };
}

// Resend refuses an unverified from-address with 403 or 422. The demo form already treats those as "use the test sender".
export function senderRefused(status: number): boolean {
  return status === 403 || status === 422;
}

export async function deliverInvite(input: {
  role: UserRole | string;
  fullName: string;
  email: string;
  company: string;
  inviterName: string;
  replyTo?: string | null;
}): Promise<{ emailed: boolean; emailError?: string; copyTo?: string }> {
  if (!process.env.RESEND_API_KEY) return { emailed: false, emailError: "Email is not set up yet (RESEND_API_KEY missing)." };
  const mail = inviteMail(input);
  const from = process.env.EMAIL_FROM || "Construction Concierge <hello@constructionconcierge.ai>";
  const replyTo = input.replyTo?.trim() || undefined;
  const { to, cc } = inviteRecipients(input.email, replyTo);
  const branded = await sendEmailResult({ from, to, cc, replyTo, subject: mail.subject, html: mail.html });
  if (branded.ok) return { emailed: true, copyTo: cc?.[0] };

  // Same escape hatch as the demo form: until constructionconcierge.ai is verified, Resend's test
  // sender can still deliver to the account inbox. Send the invite there so it can be forwarded.
  if (senderRefused(branded.status)) {
    const inbox = process.env.DEMO_REQUEST_TO || "hello@constructionconcierge.ai";
    const targets = [...new Set([inbox, replyTo].filter((v): v is string => Boolean(v)))];
    const note = `<p style="color:#666;font-size:13px">This copy came to you because the sending address is not verified in Resend yet, so it could not go straight to ${esc(input.email)}. Forward it, or verify the domain and use Resend email on Team.</p>`;
    for (const addr of targets) {
      const test = await sendEmailResult({
        from: "Construction Concierge <onboarding@resend.dev>",
        to: [addr],
        subject: mail.subject,
        html: mail.html + note,
      });
      if (!test.ok) continue;
      const same = addr.toLowerCase() === input.email.toLowerCase();
      return {
        emailed: same,
        copyTo: addr,
        emailError: same ? undefined : `Resend has not verified the sending domain, so this went to ${addr} instead of ${input.email}. Forward that message, then verify the domain.`,
      };
    }
  }
  return { emailed: false, emailError: branded.detail };
}

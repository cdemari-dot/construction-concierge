import type { UserRole } from "@/lib/types/database";
import { sendEmail } from "./send";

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

export async function deliverInvite(input: {
  role: UserRole | string;
  fullName: string;
  email: string;
  company: string;
  inviterName: string;
  replyTo?: string | null;
}): Promise<{ emailed: boolean; emailError?: string }> {
  if (!process.env.RESEND_API_KEY) return { emailed: false, emailError: "Email is not set up yet (RESEND_API_KEY missing)." };
  const mail = inviteMail(input);
  const from = process.env.EMAIL_FROM || "Construction Concierge <hello@constructionconcierge.ai>";
  const replyTo = input.replyTo?.trim() || undefined;
  const cc = replyTo && replyTo.toLowerCase() !== input.email.toLowerCase() ? [replyTo] : undefined;
  try {
    await sendEmail({ from, to: [input.email], cc, replyTo, subject: mail.subject, html: mail.html });
    return { emailed: true };
  } catch (e) {
    return { emailed: false, emailError: e instanceof Error ? e.message : "Email failed." };
  }
}

"use server";

import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { DEVICE_COOKIE, PIN_EMAIL_DOMAIN, readToken } from "@/lib/deviceToken";
import { createAdminClient } from "@/lib/supabase/admin";
import { signInAs } from "@/lib/pinSession";

// Foreman sign-in with only a 4-digit PIN, on a phone that was set up from the dashboard.
export async function pinSignIn(pin: string): Promise<{ error?: string }> {
  const company = readToken((await cookies()).get(DEVICE_COOKIE)?.value, "device");
  if (!company) return { error: "This phone isn't set up. Ask the office for the setup QR code." };
  if (!/^\d{4}$/.test(pin)) return { error: "Enter your 4-digit PIN." };

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("verify_foreman_pin", { p_company: company, p_pin: pin });
  if (error) return { error: "PIN sign-in isn't switched on yet. Tell the office." };
  const r = data as { ok?: boolean; locked?: boolean; id?: string; email?: string | null; auth_user_id?: string | null };
  if (r.locked) return { error: "Too many wrong PINs. Wait 15 minutes." };
  if (!r.ok || !r.id) return { error: "PIN not recognized. Only foremen can sign in here." };

  let email = r.email ?? null;
  if (r.auth_user_id) {
    const { data: u } = await admin.auth.admin.getUserById(r.auth_user_id);
    email = u.user?.email ?? email;
  } else {
    // First PIN sign-in: make the behind-the-scenes login. The database links it to this foreman by email.
    if (!email) {
      email = `pin-${r.id}@${PIN_EMAIL_DOMAIN}`;
      const { error: setError } = await admin.from("profiles").update({ email }).eq("id", r.id);
      if (setError) return { error: "Could not set up your sign-in. Tell the office." };
    }
    const { error: createError } = await admin.auth.admin.createUser({ email, password: `${randomUUID()}${randomUUID()}`, email_confirm: true });
    if (createError) return { error: "Could not set up your sign-in. Tell the office." };
  }
  if (!email) return { error: "Could not sign in. Tell the office." };
  return (await signInAs(email)) ? { error: "Could not sign in. Try again." } : {};
}

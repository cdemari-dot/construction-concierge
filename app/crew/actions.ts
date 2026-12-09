"use server";

import { cookies } from "next/headers";
import { DEVICE_COOKIE, readToken } from "@/lib/deviceToken";
import { createAdminClient } from "@/lib/supabase/admin";
import { loginEmailFor, signInAs } from "@/lib/pinSession";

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

  const l = await loginEmailFor(r as { id: string; email?: string | null; auth_user_id?: string | null });
  if (!l.email) return { error: l.error ?? "Could not sign in. Tell the office." };
  return (await signInAs(l.email)) ? { error: "Could not sign in. Try again." } : {};
}

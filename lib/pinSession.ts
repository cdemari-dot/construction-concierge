import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { randomUUID } from "node:crypto";
import { PIN_EMAIL_DOMAIN } from "@/lib/deviceToken";

// Signs this browser in as an existing login without a password: the server makes a one-time
// token with the service key and redeems it straight away, so it never leaves the server.
export async function signInAs(email: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) return error?.message ?? "Could not sign in";
  const supabase = await createClient();
  const { error: otpError } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token });
  return otpError?.message ?? null;
}

// The email of the behind-the-scenes login for a foreman, making it on first use.
export async function loginEmailFor(r: { id: string; email?: string | null; auth_user_id?: string | null }): Promise<{ email?: string; error?: string }> {
  const admin = createAdminClient();
  let email = r.email ?? null;
  if (r.auth_user_id) {
    const { data: u } = await admin.auth.admin.getUserById(r.auth_user_id);
    email = u.user?.email ?? email;
  } else {
    // First sign-in: make the login. The database links it to this foreman by email.
    if (!email) {
      email = `pin-${r.id}@${PIN_EMAIL_DOMAIN}`;
      const { error: setError } = await admin.from("profiles").update({ email }).eq("id", r.id);
      if (setError) return { error: "Could not set up your sign-in. Tell the office." };
    }
    const { error: createError } = await admin.auth.admin.createUser({ email, password: `${randomUUID()}${randomUUID()}`, email_confirm: true });
    if (createError) return { error: "Could not set up your sign-in. Tell the office." };
  }
  return email ? { email } : { error: "Could not sign in. Tell the office." };
}

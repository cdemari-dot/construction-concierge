import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { PIN_EMAIL_DOMAIN } from "@/lib/deviceToken";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

// A foreman's behind-the-scenes login, and the one-time token that signs this
// browser in as that login. The token never leaves the server.

type Admin = ReturnType<typeof createAdminClient>;
type AuthErr = { status?: number; code?: string; message?: string } | null;

export type PreparedLogin = {
  email?: string;
  /** Set when a link was already minted, so the caller must not mint a second one. */
  tokenHash?: string;
  otpType?: string;
  error?: string;
};

export function isMissingAuthUser(error: AuthErr): boolean {
  if (!error) return false;
  if (error.status === 404 || error.code === "user_not_found") return true;
  return /user.+not found/i.test(error.message ?? "");
}

function isEmailTaken(error: AuthErr): boolean {
  if (!error) return false;
  if (error.code === "email_exists" || error.code === "user_already_exists") return true;
  return /already been registered|already exists/i.test(error.message ?? "");
}

function authCookieSnapshot(jar: { getAll(): { name: string; value: string }[] }): string {
  return jar
    .getAll()
    .filter((c) => c.name.includes("-auth-token"))
    .map((c) => `${c.name}=${c.value}`)
    .sort()
    .join("|");
}

// Verifies a one-time token and writes the session cookie. Cookie writes are
// not swallowed here: a session that never reached the jar looks like success
// and then the next page bounces to the office login.
async function establishSession(tokenHash: string, otpType: string): Promise<string | null> {
  const jar = await cookies();
  const before = authCookieSnapshot(jar);
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return jar.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => jar.set(name, value, options));
      },
    },
  });
  const { data, error } = await supabase.auth.verifyOtp({ type: otpType as EmailOtpType, token_hash: tokenHash });
  if (error) return error.message;
  if (!data.session) return "Could not sign in";
  const after = authCookieSnapshot(jar);
  if (!after || after === before) return "Could not sign in";
  return null;
}

export async function signInWithToken(tokenHash: string, otpType = "magiclink"): Promise<string | null> {
  return establishSession(tokenHash, otpType);
}

// Signs this browser in as an existing login without a password.
export async function signInAs(email: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const token = data?.properties?.hashed_token;
  if (error || !token) return error?.message ?? "Could not sign in";
  return establishSession(token, data.properties?.verification_type || "magiclink");
}

// Attaches an auth user to this foreman only. Refuses when that login already
// belongs to someone else, so a shared or stale email cannot sign the phone
// in as the wrong person.
async function claimAuthUser(admin: Admin, profileId: string, authUserId: string): Promise<boolean> {
  const { data: mine, error: readError } = await admin.from("profiles").select("auth_user_id").eq("id", profileId).maybeSingle();
  if (readError || !mine) return false;
  if (mine.auth_user_id === authUserId) return true;
  if (mine.auth_user_id) return false;

  const { data: other } = await admin.from("profiles").select("id").eq("auth_user_id", authUserId).neq("id", profileId).maybeSingle();
  if (other) return false;

  const { data: updated, error } = await admin
    .from("profiles")
    .update({ auth_user_id: authUserId })
    .eq("id", profileId)
    .is("auth_user_id", null)
    .select("id");
  if (error) return false;
  if (updated?.length) return true;

  const { data: again } = await admin.from("profiles").select("auth_user_id").eq("id", profileId).maybeSingle();
  return again?.auth_user_id === authUserId;
}

// The email of the behind-the-scenes login for a foreman.
// First sign-in creates it. A repeat sign-in reuses it. If the profile still
// points at an auth user that was deleted, the link is cleared and the login
// is created again. block_uninvited_signups only allows the create when this
// profile has a matching email and a null auth_user_id, so that is set first.
export async function loginEmailFor(r: { id: string; email?: string | null; auth_user_id?: string | null }): Promise<PreparedLogin> {
  const admin = createAdminClient();
  const { data: profile, error } = await admin.from("profiles").select("id, email, auth_user_id, role, status").eq("id", r.id).maybeSingle();
  if (error || !profile) return { error: "Could not sign in. Tell the office." };
  if (profile.role !== "foreman" || profile.status !== "active") return { error: "PIN not recognized. Only foremen can sign in here." };

  if (profile.auth_user_id) {
    const { data, error: lookupError } = await admin.auth.admin.getUserById(profile.auth_user_id);
    if (data.user?.email) return { email: data.user.email };
    if (data.user) return { error: "Could not sign in. Tell the office." };
    // A network error must not clear a live login and mint a second one.
    if (lookupError && !isMissingAuthUser(lookupError)) return { error: "Could not sign in. Try again." };
    const { error: clearError } = await admin.from("profiles").update({ auth_user_id: null }).eq("id", profile.id).eq("auth_user_id", profile.auth_user_id);
    if (clearError) return { error: "Could not set up your sign-in. Tell the office." };
  }

  let email = profile.email?.trim().toLowerCase() ?? "";
  if (!email) email = `pin-${profile.id}@${PIN_EMAIL_DOMAIN}`;
  // The invite trigger matches on lower(email) and refuses the insert unless this row is still unclaimed.
  if ((profile.email ?? "").trim().toLowerCase() !== email) {
    const { error: setError } = await admin.from("profiles").update({ email }).eq("id", profile.id).is("auth_user_id", null);
    if (setError) return { error: "Could not set up your sign-in. Tell the office." };
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password: randomUUID(),
    email_confirm: true,
  });
  if (!createError && created.user?.id) {
    if (!(await claimAuthUser(admin, profile.id, created.user.id))) return { error: "Could not set up your sign-in. Tell the office." };
    return { email: created.user.email ?? email };
  }

  if (createError && isEmailTaken(createError)) {
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const token = link?.properties?.hashed_token;
    const userId = link?.user?.id;
    if (linkError || !token || !userId) return { error: "Could not set up your sign-in. Tell the office." };
    if (!(await claimAuthUser(admin, profile.id, userId))) return { error: "Could not sign in. Tell the office." };
    return { email: link.user?.email ?? email, tokenHash: token, otpType: link.properties?.verification_type || "magiclink" };
  }

  const { data: again } = await admin.from("profiles").select("auth_user_id").eq("id", profile.id).maybeSingle();
  if (again?.auth_user_id) {
    const { data } = await admin.auth.admin.getUserById(again.auth_user_id);
    if (data.user?.email) return { email: data.user.email };
  }
  return { error: "Could not set up your sign-in. Tell the office." };
}

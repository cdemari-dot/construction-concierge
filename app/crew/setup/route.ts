import { NextResponse, type NextRequest } from "next/server";
import { DEVICE_COOKIE, makeToken, readToken } from "@/lib/deviceToken";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseServiceRoleKey } from "@/lib/supabase/env";
import { isMissingAuthUser, loginEmailFor, signInAs, signInWithToken } from "@/lib/pinSession";

const YEAR = 365 * 24 * 3600;

// Where a setup QR lands. phone: remember the company, then ask for a PIN. tablet: sign the shared
// tablet in as the company's kiosk login and open Crew Punch. foreman: sign that person in and open Field.
export async function GET(request: NextRequest) {
  const t = request.nextUrl.searchParams.get("t");
  const go = (path: string, companyId?: string) => {
    const res = NextResponse.redirect(new URL(path, request.url));
    if (companyId) {
      res.cookies.set(DEVICE_COOKIE, makeToken(companyId, "device", YEAR), {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: YEAR,
      });
    }
    return res;
  };

  if (!supabaseServiceRoleKey) return go("/crew?e=nokey");

  let deviceCompany: string | undefined;
  try {
    const phone = readToken(t, "phone");
    if (phone) return go("/crew", phone);

    // A foreman's personal link: signs this phone in as them, then opens the Field app.
    // The device cookie lets the same phone fall back to a PIN if the session is dropped.
    const fid = readToken(t, "foreman");
    if (fid) {
      const { data: f } = await createAdminClient().from("profiles").select("id, role, status, company_id").eq("id", fid).maybeSingle();
      if (!f || f.role !== "foreman" || f.status !== "active" || !f.company_id) return go("/crew?e=expired");
      deviceCompany = f.company_id;
      const prepared = await loginEmailFor({ id: f.id });
      if (!prepared.email) return go("/crew?e=failed", f.company_id);
      const err = prepared.tokenHash ? await signInWithToken(prepared.tokenHash, prepared.otpType) : await signInAs(prepared.email);
      return go(err ? "/crew?e=failed" : "/m", f.company_id);
    }

    const tablet = readToken(t, "tablet");
    if (tablet) {
      const admin = createAdminClient();
      const { data } = await admin
        .from("profiles")
        .select("email, auth_user_id")
        .eq("company_id", tablet)
        .eq("role", "kiosk")
        .eq("status", "active")
        .not("auth_user_id", "is", null)
        .limit(1);
      const row = data?.[0];
      if (!row?.email || !row.auth_user_id) return go("/crew?e=nokiosk");
      const { data: userData, error: userError } = await admin.auth.admin.getUserById(row.auth_user_id);
      if (!userData.user) return go(userError && !isMissingAuthUser(userError) ? "/crew?e=failed" : "/crew?e=gone");
      const email = userData.user.email ?? row.email;
      return (await signInAs(email)) ? go("/crew?e=failed") : go("/kiosk");
    }

    return go("/crew?e=expired");
  } catch {
    return go("/crew?e=failed", deviceCompany);
  }
}

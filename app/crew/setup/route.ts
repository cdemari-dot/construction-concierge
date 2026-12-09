import { NextResponse, type NextRequest } from "next/server";
import { DEVICE_COOKIE, makeToken, readToken } from "@/lib/deviceToken";
import { createAdminClient } from "@/lib/supabase/admin";
import { loginEmailFor, signInAs } from "@/lib/pinSession";

const YEAR = 365 * 24 * 3600;

// Where a setup QR lands. phone: remember the company, then ask for a PIN. tablet: sign the shared
// tablet in as the company's kiosk login and open Crew Punch.
export async function GET(request: NextRequest) {
  const t = request.nextUrl.searchParams.get("t");
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));

  const phone = readToken(t, "phone");
  if (phone) {
    const res = go("/crew");
    res.cookies.set(DEVICE_COOKIE, makeToken(phone, "device", YEAR), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: YEAR });
    return res;
  }

  // A foreman's personal link: signs this phone in as them, then opens the Field app. No PIN, no email.
  const fid = readToken(t, "foreman");
  if (fid) {
    const { data: f } = await createAdminClient().from("profiles").select("id,email,auth_user_id,role,status").eq("id", fid).maybeSingle();
    if (!f || f.role !== "foreman" || f.status !== "active") return go("/crew?e=expired");
    const l = await loginEmailFor(f);
    if (!l.email) return go("/crew?e=failed");
    return (await signInAs(l.email)) ? go("/crew?e=failed") : go("/m");
  }

  const tablet = readToken(t, "tablet");
  if (tablet) {
    const { data } = await createAdminClient()
      .from("profiles")
      .select("email")
      .eq("company_id", tablet)
      .eq("role", "kiosk")
      .eq("status", "active")
      .not("auth_user_id", "is", null)
      .limit(1);
    const email = data?.[0]?.email as string | undefined;
    if (!email) return go("/crew?e=nokiosk");
    return (await signInAs(email)) ? go("/crew?e=failed") : go("/kiosk");
  }

  return go("/crew?e=expired");
}

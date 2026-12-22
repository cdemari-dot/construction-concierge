import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { foremanSignInPath, kioskLoginNext, visitLoginNext } from "@/lib/auth/entry";
import { homeFor } from "@/lib/auth/home";
import type { UserRole } from "@/lib/types/database";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/login", "/accept-invite"];

function redirectTo(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url);
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  if (!isSupabaseConfigured) {
    // Let pages render their own "connect Supabase" setup banner instead of
    // redirect-looping before a project is configured.
    return response;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const pathname = request.nextUrl.pathname;
  // Public marketing pages and the "Book a demo" form, signed in or not.
  if (["/api/demo-request", "/privacy", "/terms", "/robots.txt", "/sitemap.xml"].includes(pathname) || pathname.startsWith("/opengraph-image")) return response;
  // The daily follow-up job has no signed-in user; the route itself requires CRON_SECRET.
  if (pathname === "/api/cron/follow-ups") return response;
  // The platform admin is separate from the company apps: it has its own sign-in and never redirects into them.
  if (pathname === "/admin") return response;
  // The crew PIN page and its setup links work signed in or out.
  if (pathname === "/crew" || pathname === "/crew/setup") return response;
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!user) {
    if (!isPublic && pathname !== "/") {
      // The Field PWA opens at /m. With no session, the foreman sign-in is /crew
      // (PIN, or the office QR), whether or not this browser still has the device
      // cookie. Office routes and Crew Punch stay on the email login.
      if (foremanSignInPath(pathname)) {
        const url = request.nextUrl.clone();
        url.pathname = "/crew";
        url.search = "";
        return NextResponse.redirect(url);
      }
      const next = kioskLoginNext(pathname) ?? visitLoginNext(pathname);
      // The kiosk destination rides in the address too, for browsers that drop the cookie (home screen apps, scanners).
      const login = next ? NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, request.url)) : redirectTo(request, "/login");
      if (next || /^\/admin(\/|$)/.test(pathname)) login.cookies.set("cc-next", next ?? pathname, { path: "/", maxAge: 600, sameSite: "lax" });
      return login;
    }
    return response;
  }

  // Signed in. /onboarding is where an authenticated user with no `profiles`
  // row yet (signup requires email confirmation, so the company/profile
  // can't be created until the *next* sign-in, after confirming) finishes
  // setup — never redirect away from it based on profile state, or a user
  // who hasn't finished onboarding would bounce in a loop between here and
  // whatever page sent them to /login.
  if (pathname === "/onboarding") return response;

  // A paused or cancelled company is locked out (the database also hides its data from them).
  if (pathname === "/suspended") return response;
  const { data: access } = await supabase.rpc("my_access_status");
  if (access === "paused" || access === "cancelled") return redirectTo(request, "/suspended");

  const { data: profile } = await supabase.from("profiles").select("role").eq("auth_user_id", user.id).maybeSingle();

  if (!profile) return redirectTo(request, "/onboarding");

  if (isPublic) {
    // Already signed in and headed for a field app: go there, not to the role's home.
    const next = request.nextUrl.searchParams.get("next") ?? "";
    if (/^\/(m|kiosk|v)(\/[A-Za-z0-9-]*)?$/.test(next)) return NextResponse.redirect(new URL(next, request.url));
    return redirectTo(request, homeFor((profile as { role: UserRole }).role));
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Run on everything except static assets, so the Supabase session
     * cookie stays refreshed on every navigation.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)",
  ],
};

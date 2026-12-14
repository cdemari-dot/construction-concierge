import type { Metadata } from "next";
import { cookies } from "next/headers";
import { DEVICE_COOKIE, readToken } from "@/lib/deviceToken";
import { supabaseServiceRoleKey } from "@/lib/supabase/env";
import { CrewPin } from "./CrewPin";

export const metadata: Metadata = { title: "Crew sign in", manifest: "/field-app.webmanifest" };

const NOTICES: Record<string, string> = {
  expired: "That setup code has expired. Ask the office for a new one.",
  nokiosk: "No active tablet login. On Team, add or reactivate a kiosk login.",
  gone: "That tablet login no longer works. On Team, deactivate it and add a new kiosk login.",
  failed: "Setup did not work. Tell the office.",
  nokey: "PIN sign-in isn't switched on yet. Tell the office.",
};

// The foreman's own sign-in page: a PIN pad, separate from the office email login.
export default async function CrewPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const hasKey = Boolean(supabaseServiceRoleKey);
  const ready = hasKey && Boolean(readToken((await cookies()).get(DEVICE_COOKIE)?.value, "device"));
  const notice = !hasKey
    ? NOTICES.nokey
    : e === "failed" && ready
      ? "Sign-in did not finish. Enter your 4-digit PIN."
      : e
        ? (NOTICES[e] ?? null)
        : ready
          ? null
          : "This phone isn't set up. Scan the setup QR code from the office first.";

  return (
    <div className="hub" style={{ minHeight: "100vh", padding: 16 }}>
      <CrewPin notice={notice} />
    </div>
  );
}

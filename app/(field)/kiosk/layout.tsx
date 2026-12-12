import type { Metadata, Viewport } from "next";
import { requireRole } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/env";

// Crew Punch is its own installable app (own name, icon, start URL and scope).
export const metadata: Metadata = {
  title: "Crew Punch",
  manifest: "/crew-punch.webmanifest",
  appleWebApp: { capable: true, title: "Crew Punch", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#0B0B0D" };

export default async function KioskLayout({ children }: { children: React.ReactNode }) {
  if (isSupabaseConfigured) {
    // The tablet's own login. A signed-out iPad goes to the office email form,
    // not the foreman PIN screen. A foreman who lands here is sent back to Field.
    await requireRole(["owner", "pm", "foreman", "worker", "kiosk"]);
  }
  return <div className="hub kiosk-ink">{children}</div>;
}

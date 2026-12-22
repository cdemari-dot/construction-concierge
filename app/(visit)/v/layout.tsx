import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/home";
import { HubFX } from "@/components/ui/HubFX";
import { VisitChrome } from "@/components/visits/VisitChrome";

// The Site visit app: its own installable app for PMs and estimators, separate from the office app, the
// foreman Field app and Crew Punch. Estimators land here after signing in; PMs and the owner can open it too.
export const metadata: Metadata = {
  title: "CC Visits",
  manifest: "/visit-app.webmanifest",
  appleWebApp: { capable: true, title: "CC Visits", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#FAFAF8" };

export default async function VisitAppLayout({ children }: { children: React.ReactNode }) {
  let role: string | null = null;
  if (isSupabaseConfigured) {
    const user = await getCurrentUser();
    if (!user) redirect("/login?next=%2Fv");
    if (!["owner", "pm", "estimator"].includes(user.profile.role)) redirect(homeFor(user.profile.role));
    role = user.profile.role;
  }
  return (
    <div className="hub" style={{ minHeight: "100vh", padding: 16, paddingTop: "calc(16px + env(safe-area-inset-top))" }}>
      <HubFX />
      <VisitChrome canOffice={role === "owner" || role === "pm"} />
      <div style={{ maxWidth: 760, margin: "0 auto" }}>{children}</div>
    </div>
  );
}

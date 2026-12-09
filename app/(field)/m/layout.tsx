import type { Metadata, Viewport } from "next";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { WrongLogin } from "@/components/field/WrongLogin";

// The Field app is its own installable app, separate from the Crew Punch kiosk.
export const metadata: Metadata = {
  title: "CC Field",
  manifest: "/field-app.webmanifest",
  appleWebApp: { capable: true, title: "CC Field", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#FAFAF8" };

export default async function FieldAppLayout({ children }: { children: React.ReactNode }) {
  // The punch-clock login (Worker role) belongs to the kiosk app, not the foreman app.
  if (isSupabaseConfigured) {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    // Don't silently bounce a kiosk/punch login to the clock screen: say what is wrong and let them switch.
    if (user.profile.role === "kiosk" || user.profile.role === "worker") return <WrongLogin />;
  }
  return children;
}

import Image from "next/image";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/dashboard/SignOutButton";
import { HubFX } from "@/components/ui/HubFX";

// The platform admin stands on its own: no company dashboard around it. Who may see the data is
// decided by the database (platform_admins), so this layout only requires a signed-in session.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  return (
    <div className="hub" style={{ minHeight: "100vh", padding: 16 }}>
      <HubFX />
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Image src="/brand/logo-mark.png" alt="" width={32} height={32} />
            <b>Construction Concierge</b>
          </div>
          <div style={{ width: 120 }}>
            <SignOutButton />
          </div>
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}

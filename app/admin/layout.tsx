import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { AdminLogin } from "@/components/dashboard/AdminLogin";
import { AdminSignOut } from "@/components/dashboard/AdminSignOut";
import { HubFX } from "@/components/ui/HubFX";

// The platform admin stands on its own: no company dashboard around it. Who may see the data is
// decided by the database (platform_admins), and signed-out visitors get the admin's own sign-in here.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return (
      <div className="hub" style={{ minHeight: "100vh", padding: 16 }}>
        <AdminLogin />
      </div>
    );
  }

  return (
    <div className="hub" style={{ minHeight: "100vh", padding: 16 }}>
      <HubFX />
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Image src="/brand/logo-mark.png" alt="" width={32} height={32} />
            <b>Construction Concierge</b>
          </div>
          <AdminSignOut />
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}

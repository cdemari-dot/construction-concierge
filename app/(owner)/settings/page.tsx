import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { LogoUpload } from "@/components/ui/LogoUpload";
import { loadDocSettings } from "@/lib/docSettings";
import { DocSettingsForm } from "./DocSettingsForm";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("companies").select("*").eq("id", user.profile.company_id).maybeSingle();
  const co = data as { name: string; logo_path?: string | null } | null;
  const s = await loadDocSettings(supabase, user.profile.company_id);

  return (
    <div style={{ maxWidth: 620, display: "grid", gap: 14 }}>
      <h1 className="display" style={{ fontSize: 28 }}>Company &amp; documents</h1>
      <p style={{ color: "var(--mute)", fontSize: 13.5 }}>Your logo and contact line appear on field-report PDFs: daily logs, extras, T&amp;M tickets and incident reports.</p>
      <DocSettingsForm initial={{ name: co?.name ?? "", contact: s.contact, terms: s.terms }} />
      <div className="cc-card cc-in" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <LogoUpload companyId={user.profile.company_id} hasLogo={!!co?.logo_path} />
        <span style={{ color: "var(--mute)", fontSize: 12 }}>Use PNG or JPG so it also appears in the PDFs.</span>
      </div>
    </div>
  );
}

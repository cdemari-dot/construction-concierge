import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { TemplateList, type TemplateSummary } from "@/components/visits/TemplateList";
import { cleanSections } from "@/lib/visits/form";
import type { VisitTemplate } from "@/lib/types/database";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  if (!isSupabaseConfigured) return <SetupBanner />;
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("visit_templates").select("*").eq("archived", false).order("name");
  if (error) {
    return (
      <div className="cc-card">
        <b>The Site visit app needs one more update on the server.</b>
        <p style={{ color: "var(--mute)", marginTop: 6, fontSize: 13 }}>The owner needs to run migrations 0033 and 0034 in the Supabase SQL editor.</p>
        <Link href="/v" className="cc-btn ghost sm" style={{ marginTop: 10 }}>
          Back to visits
        </Link>
      </div>
    );
  }
  const templates: TemplateSummary[] = ((data ?? []) as VisitTemplate[]).map((t) => ({
    id: t.id,
    name: t.name,
    trade: t.trade,
    shared: t.shared,
    mine: t.owner_id === user.profile.id,
    sections: cleanSections(t.sections),
  }));
  return (
    <div>
      <h1 className="display" style={{ fontSize: 24, marginBottom: 8 }}>Question templates</h1>
      <TemplateList templates={templates} companyId={user.profile.company_id} me={user.profile.id} />
    </div>
  );
}

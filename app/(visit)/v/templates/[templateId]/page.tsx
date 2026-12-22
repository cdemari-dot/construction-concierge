import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { TemplateEditor } from "@/components/visits/TemplateEditor";
import { cleanSections } from "@/lib/visits/form";
import type { VisitTemplate } from "@/lib/types/database";

export const dynamic = "force-dynamic";

export default async function TemplateEditPage({ params }: { params: Promise<{ templateId: string }> }) {
  if (!isSupabaseConfigured) return <SetupBanner />;
  const { templateId } = await params;
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("visit_templates").select("*").eq("id", templateId).maybeSingle();
  const t = data as VisitTemplate | null;
  if (!t) notFound();
  // Only the maker (or the owner) can change a list. Someone else's shared list is copied from the list page.
  if (t.owner_id !== user.profile.id && user.profile.role !== "owner") notFound();
  return (
    <div>
      <h1 className="display" style={{ fontSize: 24, marginBottom: 8 }}>Edit question list</h1>
      <TemplateEditor id={t.id} initial={{ name: t.name, trade: t.trade ?? "", shared: t.shared, sections: cleanSections(t.sections), canShare: true }} />
    </div>
  );
}

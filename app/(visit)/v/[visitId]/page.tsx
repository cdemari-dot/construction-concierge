import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { VisitForm, type PhotoRow, type TemplateOpt, type VisitData } from "@/components/visits/VisitForm";
import { cleanSections } from "@/lib/visits/form";
import type { VisitPhoto, VisitTemplate } from "@/lib/types/database";

export const dynamic = "force-dynamic";

export default async function VisitPage({ params }: { params: Promise<{ visitId: string }> }) {
  if (!isSupabaseConfigured) return <SetupBanner />;
  const { visitId } = await params;
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();

  const { data: visit } = await supabase.from("site_visits").select("*").eq("id", visitId).maybeSingle();
  if (!visit) notFound();

  const [tpl, ph] = await Promise.all([
    supabase.from("visit_templates").select("*").eq("archived", false).order("name"),
    supabase.from("visit_photos").select("*").eq("visit_id", visitId).order("taken_at"),
  ]);

  // Migration 0034 adds the template and photo tables. Say so plainly instead of showing a broken form.
  if (tpl.error || ph.error || !("answers" in visit)) {
    return (
      <div className="cc-card">
        <b>The Site visit app needs one more update on the server.</b>
        <p style={{ color: "var(--mute)", marginTop: 6, fontSize: 13 }}>The owner needs to run migrations 0033 and 0034 in the Supabase SQL editor. Nothing is lost.</p>
        <Link href="/v" className="cc-btn ghost sm" style={{ marginTop: 10 }}>
          Back to visits
        </Link>
      </div>
    );
  }

  const photoRows = (ph.data ?? []) as VisitPhoto[];
  const signed = photoRows.length ? await supabase.storage.from("visit-photos").createSignedUrls(photoRows.map((p) => p.path), 3600) : { data: [] as { path: string | null; signedUrl: string }[] };
  const urlFor = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  const photos: PhotoRow[] = photoRows.map((p) => ({ id: p.id, path: p.path, caption: p.caption, area: p.area, url: urlFor.get(p.path) ?? null, gps: p.lat != null }));

  const templates: TemplateOpt[] = ((tpl.data ?? []) as VisitTemplate[]).map((t) => ({
    id: t.id,
    name: t.name,
    trade: t.trade,
    shared: t.shared && t.owner_id !== user.profile.id,
    sections: cleanSections(t.sections),
  }));

  return <VisitForm visit={visit as VisitData} templates={templates} photos={photos} me={user.profile.id} />;
}

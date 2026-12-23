import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { AddCrewForm, CrewRow, InviteTeamForm } from "@/components/dashboard/TeamForms";
import { openPin } from "@/lib/pinVault";
import { schedulesFromDb } from "@/lib/union/fromDb";
import { schedulesOrOfficial } from "@/lib/union/teamRate";
import type { PayRate, Profile, UnionRateSchedule } from "@/lib/types/database";

export default async function TeamPage() {
  if (!isSupabaseConfigured) return <SetupBanner />;

  const supabase = await createClient();
  const [{ data: profiles }, { data: rates }, { data: vault }, { data: schedules }, me] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at", { ascending: true }),
    supabase.from("pay_rates").select("*"),
    supabase.from("pin_vault").select("profile_id, pin_enc"), // Owner/PM only by RLS; empty if the table is not created yet
    supabase.from("union_rate_schedules").select("*"),
    getCurrentUser(),
  ]);
  const canSee = me?.profile.role === "owner" || me?.profile.role === "pm";
  const pinBy = new Map(canSee ? ((vault ?? []) as { profile_id: string; pin_enc: string }[]).map((v) => [v.profile_id, openPin(v.pin_enc)]) : []);
  const list = (profiles ?? []) as Profile[];
  const rateBy = new Map(((rates ?? []) as PayRate[]).map((r) => [r.profile_id, r]));
  const scheduleRows = schedulesOrOfficial(schedulesFromDb((schedules ?? []) as UnionRateSchedule[]));

  return (
    <div>
      <h1 className="display" style={{ fontSize: 22, marginBottom: 4 }}>
        Team
      </h1>
      <p style={{ color: "var(--mute)", fontSize: 13, marginBottom: 16 }}>
        Workers (and Foremen) get a PIN for the kiosk. Each person is given the next employee number automatically. A Foreman can also be invited with a login so they can use the field app on their own phone. After the name, pick Unionized or Non-Union. Unionized asks which LiUNA local and classification, then fills the hourly rate from today&apos;s Day Total Package and shows the Night rate — only Owner/PM can see rates.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 16 }}>
        <AddCrewForm schedules={scheduleRows} />
        <InviteTeamForm schedules={scheduleRows} />
      </div>

      <section className="cc-card">
        <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 4 }}>
          Everyone
        </h3>
        <div>
          {list.map((p) => (
            <CrewRow key={p.id} profile={p} isSelf={p.id === me?.profile.id} rate={rateBy.get(p.id) ?? null} pin={pinBy.get(p.id) ?? null} schedules={scheduleRows} />
          ))}
          {list.length === 0 && <div style={{ color: "var(--mute)", fontSize: 13, paddingTop: 10 }}>No one yet.</div>}
        </div>
      </section>
    </div>
  );
}

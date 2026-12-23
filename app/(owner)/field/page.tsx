import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { QrLink } from "@/components/dashboard/QrLink";
import { getCurrentUser } from "@/lib/auth/session";
import { supabaseServiceRoleKey } from "@/lib/supabase/env";
import { makeToken } from "@/lib/deviceToken";
import { personLabel } from "@/lib/employeeNumber";
import type { Job } from "@/lib/types/database";

export default async function FieldPage() {
  if (!isSupabaseConfigured) return <SetupBanner />;

  const h = await headers();
  const host = h.get("host")?.split(",")[0]?.trim() ?? "";
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() === "http" ? "http" : "https";
  const origin = host ? `${proto}://${host}` : "";

  const supabase = await createClient();
  const me = await getCurrentUser();
  const company = supabaseServiceRoleKey && me && (me.profile.role === "owner" || me.profile.role === "pm") ? me.profile.company_id : null;
  const { data } = await supabase.from("jobs").select("*").eq("status", "active").order("job_number");
  const jobs = (data ?? []) as Job[];
  const { data: fm } = await supabase.from("profiles").select("id,full_name,employee_number").eq("role", "foreman").eq("status", "active").order("full_name");
  const foremen = (fm ?? []) as { id: string; full_name: string; employee_number?: string | null }[];

  return (
    <div>
      <h1 className="display" style={{ fontSize: 22, marginBottom: 4 }}>
        Field app
      </h1>
      <p style={{ color: "var(--mute)", fontSize: 13, marginBottom: 16, maxWidth: 720, lineHeight: 1.6 }}>
        Two separate apps, both talking straight to Concierge. <b style={{ color: "var(--text)" }}>Crew Punch</b> is the jobsite iPad: crew clock in and out with their PIN, photo, PPE check and safety talk.
        Give each iPad its own login (invite a team member with role Kiosk login and an email on Team, e.g. &ldquo;Eglinton kiosk&rdquo;), sign in once, pick the site, then Share &rarr; Add to Home Screen.{" "}
        <b style={{ color: "var(--text)" }}>Field</b> is the foreman&apos;s own phone app: today&apos;s scheduled sites, crew status, daily log, extras, T&amp;M tickets (with photos) and incidents. Foreman signs in with their own login, then Add to Home Screen.
      </p>

      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 10 }}>Set up a device for PIN-only use</h3>
      {company ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 12, marginBottom: 24 }}>
          <QrLink secret origin={origin} path={`/crew/setup?t=${makeToken(company, "phone", 86400)}`} label="Foreman phone" hint="Scan once. After that the foreman signs in with just their 4-digit PIN." />
          <QrLink secret origin={origin} path={`/crew/setup?t=${makeToken(company, "tablet", 86400)}`} label="Crew Punch tablet" hint="Scan once with the tablet. It opens the punch pad, no email or code." />
        </div>
      ) : (
        <div className="cc-card" style={{ marginBottom: 24, color: "var(--mute)" }}>
          Not switched on yet: add SUPABASE_SERVICE_ROLE_KEY in Vercel (Settings, Environment Variables), then redeploy.
        </div>
      )}

      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 10 }}>Foreman phone app (no sign-in)</h3>
      {company ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 12, marginBottom: 24 }}>
          {foremen.map((f) => (
            <QrLink secret origin={origin} key={f.id} path={`/crew/setup?t=${makeToken(f.id, "foreman", 86400)}`} label={personLabel(f)} hint="Personal link. The foreman scans it once on their phone and stays in: no PIN or email. Opens their sites and who is punched in. Valid 24 hours to scan." />
          ))}
          {foremen.length === 0 && <div className="cc-card" style={{ color: "var(--mute)" }}>No foremen yet. Add one under Team.</div>}
        </div>
      ) : (
        <div className="cc-card" style={{ marginBottom: 24, color: "var(--mute)" }}>Needs the service key (see above).</div>
      )}

      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 10 }}>Crew Punch (jobsite iPad)</h3>
      <div style={{ marginBottom: 24, maxWidth: 520 }}>
        <QrLink origin={origin} path="/kiosk" label="Crew Punch" hint="Sign the iPad in with its kiosk login, pick the site once. Opens straight to the PIN pad after that." />
      </div>

      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 10 }}>Jobsite kiosks</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 12 }}>
        {jobs.map((j) => (
          <QrLink origin={origin} key={j.id} path={`/kiosk/${j.id}`} label={`${j.job_number} · ${j.name}`} hint="Shared punch-clock tablet for this job." />
        ))}
        {jobs.length === 0 && <div className="cc-card" style={{ color: "var(--mute)" }}>No active jobs yet. Create one under Jobs.</div>}
      </div>
    </div>
  );
}

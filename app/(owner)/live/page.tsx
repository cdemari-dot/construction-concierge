import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { LiveCrew, type LiveEntry, type LiveJob, type LivePerson } from "@/components/dashboard/LiveCrew";
import { personLabel } from "@/lib/employeeNumber";

export const dynamic = "force-dynamic";

export default async function LivePage() {
  if (!isSupabaseConfigured) return <SetupBanner />;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();

  const [{ data: openRows, error: openError }, { data: crew }, { data: jobs }, { data: me }] = await Promise.all([
    supabase
      .from("time_entries")
      .select("id, worker_id, job_id, clock_in_at, clock_in_lat, clock_in_lon, clock_in_photo_path, geofence_ok, shift_type")
      .is("clock_out_at", null)
      .order("clock_in_at", { ascending: true }),
    supabase.from("profiles").select("id, full_name, role, employee_number").in("role", ["worker", "foreman"]).eq("status", "active").order("full_name"),
    supabase.from("jobs").select("id, company_id, job_number, name, geofence_lat, geofence_lon").eq("status", "active").order("job_number"),
    supabase.from("profiles").select("id").eq("auth_user_id", auth.user?.id ?? "").maybeSingle(),
  ]);
  const open =
    openError && /shift_type|schema cache/i.test(openError.message)
      ? (
          await supabase
            .from("time_entries")
            .select("id, worker_id, job_id, clock_in_at, clock_in_lat, clock_in_lon, clock_in_photo_path, geofence_ok")
            .is("clock_out_at", null)
            .order("clock_in_at", { ascending: true })
        ).data
      : openRows;

  const people = (crew ?? []) as LivePerson[];
  const jobList = (jobs ?? []) as LiveJob[];
  const who = new Map(people.map((p) => [p.id, p]));
  const jobById = new Map(jobList.map((j) => [j.id, j]));

  // A person can be open on a job that has since been closed: look those up so the row still shows.
  const missing = [...new Set((open ?? []).map((e) => e.job_id).filter((id) => !jobById.has(id)))];
  if (missing.length) {
    const { data: extra } = await supabase.from("jobs").select("id, company_id, job_number, name, geofence_lat, geofence_lon").in("id", missing);
    for (const j of (extra ?? []) as LiveJob[]) jobById.set(j.id, j);
  }

  const entries: LiveEntry[] = (open ?? []).map((e) => {
    const j = jobById.get(e.job_id);
    return {
      id: e.id,
      workerId: e.worker_id,
      name: personLabel(who.get(e.worker_id)),
      jobId: e.job_id,
      jobNumber: j?.job_number ?? "?",
      jobName: j?.name ?? "",
      clockInAt: e.clock_in_at,
      lat: e.clock_in_lat ?? j?.geofence_lat ?? null,
      lon: e.clock_in_lon ?? j?.geofence_lon ?? null,
      gps: e.clock_in_lat != null,
      photo: Boolean(e.clock_in_photo_path),
      geofenceOk: e.geofence_ok,
      shiftType: "shift_type" in e && (e.shift_type === "day" || e.shift_type === "night") ? e.shift_type : "auto",
    };
  });

  return (
    <div>
      <h1 className="display" style={{ fontSize: 26, marginBottom: 6 }}>Live crew</h1>
      <p style={{ color: "var(--mute)", marginBottom: 16, maxWidth: 640 }}>
        Everyone clocked in right now, on a map. Pins sit where the person punched in; a punch without GPS sits at the job address. Use the buttons to clock someone out (or in) when they forget.
      </p>
      <LiveCrew entries={entries} idle={people.filter((p) => !entries.some((e) => e.workerId === p.id))} jobs={jobList} me={me?.id ?? null} />
    </div>
  );
}

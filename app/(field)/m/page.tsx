import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { getCurrentUser } from "@/lib/auth/session";
import { FieldApp } from "@/components/field/FieldApp";
import { loadFieldWeek } from "@/lib/fieldWeek";

// Some profiles store an email as the name; show "Chris", not "chris@demstos.com".
function friendlyFirstName(fullName: string): string {
  const first = fullName.split("@")[0].split(/[\s._-]+/)[0] || "there";
  return first.charAt(0).toUpperCase() + first.slice(1);
}

export default async function FieldMobilePage() {
  if (!isSupabaseConfigured) return <SetupBanner />;

  const user = await getCurrentUser();
  if (!user) redirect("/crew");

  const supabase = await createClient();
  const week = await loadFieldWeek(supabase, user.profile);
  const jobList = week.visibleJobs;

  return (
    <div>
      <FieldApp
        jobs={jobList.map((j) => ({
          id: j.id,
          company_id: j.company_id,
          job_number: j.job_number,
          name: j.name,
          geofence_lat: j.geofence_lat,
          geofence_lon: j.geofence_lon,
          geofence_radius_m: j.geofence_radius_m,
        }))}
        currentProfileId={user.profile.id}
        firstName={friendlyFirstName(user.profile.full_name)}
        week={week}
      />
    </div>
  );
}

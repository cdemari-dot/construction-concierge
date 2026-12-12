"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { geocode } from "@/lib/geocode";

export type SiteLocation = { address: string | null; lat: number | null; lon: number | null };

// Where a job site is, from its street address (the map pin is only the fallback). Never the phone's GPS:
// the weather and closest hospital must be right for the site, wherever the log is filled in.
export async function siteLocation(jobId: string): Promise<SiteLocation> {
  if (!(await getCurrentUser())) throw new Error("Not signed in");
  const supabase = await createClient();
  const { data } = await supabase.from("jobs").select("address, geofence_lat, geofence_lon").eq("id", jobId).maybeSingle();
  const job = data as { address: string | null; geofence_lat: number | null; geofence_lon: number | null } | null;
  const address = job?.address?.trim() || null;
  const found = address ? await geocode(address) : null;
  return { address, lat: found?.[0] ?? job?.geofence_lat ?? null, lon: found?.[1] ?? job?.geofence_lon ?? null };
}

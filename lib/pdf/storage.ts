import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Download a private storage object with the caller's session, so RLS still applies.
// A missing object or a denied read returns null — document export must not fail for a logo.
export async function download(supabase: SupabaseClient, bucket: string, path: string | null | undefined) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

"use client";

import { createClient } from "@/lib/supabase/client";

export function AdminSignOut() {
  return (
    <button
      type="button"
      className="cc-btn ghost sm"
      onClick={async () => {
        await createClient().auth.signOut({ scope: "local" });
        // Full load so the signed-out cookie is on the next document request.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- soft navigation can keep the old admin session
        window.location.assign("/admin");
      }}
    >
      Sign out
    </button>
  );
}

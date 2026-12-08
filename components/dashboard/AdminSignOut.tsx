"use client";

import { createClient } from "@/lib/supabase/client";

export function AdminSignOut() {
  return (
    <button
      type="button"
      className="cc-btn ghost sm"
      onClick={async () => {
        await createClient().auth.signOut({ scope: "local" });
        window.location.assign("/admin");
      }}
    >
      Sign out
    </button>
  );
}

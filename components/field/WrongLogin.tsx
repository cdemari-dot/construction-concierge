"use client";

import { createClient } from "@/lib/supabase/client";

// Shown on the foreman app when this phone is signed in as the Crew Punch (kiosk) login.
export function WrongLogin() {
  return (
    <div className="cc-card" style={{ maxWidth: 420, margin: "80px auto 0", textAlign: "center" }}>
      <h2 style={{ marginTop: 0 }}>This phone is signed in as Crew Punch</h2>
      <p style={{ opacity: 0.75 }}>
        The foreman app needs the foreman&apos;s own sign-in. Sign this phone out, then sign in as the foreman (PIN or email).
      </p>
      <button
        className="cc-btn lime"
        onClick={async () => {
          try {
            await createClient().auth.signOut({ scope: "local" });
          } finally {
            // Full load so this phone is signed out before the foreman PIN screen.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- soft navigation can keep the kiosk session
            window.location.href = "/crew";
          }
        }}
      >
        Sign out and switch
      </button>
    </div>
  );
}

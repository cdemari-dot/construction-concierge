"use client";

import { createClient } from "@/lib/supabase/client";

// Always-visible sign out for the field apps (foreman phone and kiosk iPad), so nobody gets stuck on a login.
export function FieldSignOut() {
  return (
    <button
      type="button"
      aria-label="Sign out"
      onClick={async () => {
        if (!window.confirm("Sign out of this device?")) return;
        try {
          await createClient().auth.signOut({ scope: "local" });
        } finally {
          // Foreman phones go back to the PIN pad; the tablet and office devices to the email login.
          window.location.href = window.location.pathname.startsWith("/m") ? "/crew" : "/login";
        }
      }}
      style={{
        position: "fixed",
        top: "calc(8px + env(safe-area-inset-top))",
        right: 10,
        zIndex: 60,
        fontSize: 12,
        padding: "6px 12px",
        borderRadius: 999,
        border: "1px solid var(--line, #ccc)",
        background: "var(--glass, rgba(255,255,255,.8))",
        color: "inherit",
        backdropFilter: "blur(10px)",
      }}
    >
      Sign out
    </button>
  );
}

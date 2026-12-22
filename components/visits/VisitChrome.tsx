"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Top bar of the Site visit app: where you are, and a sign out that is always reachable on a phone.
export function VisitChrome({ canOffice }: { canOffice: boolean }) {
  const path = usePathname();
  const tab = (href: string, label: string, on: boolean) => (
    <Link key={href} href={href} className={`cc-btn sm ${on ? "lime" : "ghost"}`} aria-current={on ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <div style={{ maxWidth: 760, margin: "0 auto 14px", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <b className="display" style={{ fontSize: 18, marginRight: "auto" }}>Site visits</b>
      {tab("/v", "Visits", path === "/v" || (path.startsWith("/v/") && !path.startsWith("/v/templates")))}
      {tab("/v/templates", "Question templates", path.startsWith("/v/templates"))}
      {canOffice && (
        <Link href="/dashboard" className="cc-btn ghost sm">
          Office
        </Link>
      )}
      <button
        type="button"
        className="cc-btn ghost sm"
        onClick={async () => {
          if (!window.confirm("Sign out of this device?")) return;
          try {
            await createClient().auth.signOut({ scope: "local" });
          } finally {
            window.location.href = "/login";
          }
        }}
      >
        Sign out
      </button>
    </div>
  );
}

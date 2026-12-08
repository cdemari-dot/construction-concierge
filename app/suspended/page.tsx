"use client";

import { useRouter } from "next/navigation";
import { AuthShell } from "@/components/site/AuthShell";
import { createClient } from "@/lib/supabase/client";

// Shown to people who are deactivated, or whose company is paused or cancelled.
export default function SuspendedPage() {
  const router = useRouter();
  return (
    <AuthShell tag="Account paused" title="Access is paused." lede="Your access to Construction Concierge is paused or has ended. Your data is safe. Ask your company owner, or contact hello@constructionconcierge.ai.">
      <button
        className="site-btn primary lg"
        type="button"
        onClick={async () => {
          await createClient().auth.signOut({ scope: "local" });
          router.push("/login");
          router.refresh();
        }}
      >
        Sign out
      </button>
    </AuthShell>
  );
}

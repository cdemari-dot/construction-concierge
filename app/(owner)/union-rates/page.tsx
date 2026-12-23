import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { UnionRateEditor } from "@/components/dashboard/UnionRateEditor";
import type { UnionRateSchedule } from "@/lib/types/database";

export default async function UnionRatesPage() {
  if (!isSupabaseConfigured) return <SetupBanner />;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("union_rate_schedules")
    .select("*")
    .order("union_local")
    .order("classification")
    .order("effective_from");

  return (
    <div>
      <h1 className="display" style={{ fontSize: 22, marginBottom: 4 }}>
        Union rates
      </h1>
      <p style={{ color: "var(--mute)", fontSize: 13, marginBottom: 16 }}>
        OADC–LIUNA demolition Total Package rates for Local 506 and Local 183. Job labour cost uses the row that covers the work date, then adds the night-shift premium when the punch is a night shift. Only Owner/PM can see these figures.
      </p>
      {error && (
        <div className="cc-card" style={{ color: "var(--amber)", marginBottom: 16, fontSize: 13 }}>
          Union rates aren&apos;t set up yet: run migration 0036_union_labour_rates.sql in the Supabase SQL editor.
        </div>
      )}
      <UnionRateEditor rows={(data ?? []) as UnionRateSchedule[]} />
    </div>
  );
}

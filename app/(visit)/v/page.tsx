import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { SetupBanner } from "@/components/ui/SetupBanner";
import { Tag } from "@/components/ui/Tag";
import { NewVisitForm } from "@/components/visits/NewVisitForm";
import { todayToronto } from "@/lib/today";
import type { Bid, SiteVisit } from "@/lib/types/database";

export const dynamic = "force-dynamic";

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export default async function VisitHome() {
  if (!isSupabaseConfigured) return <SetupBanner />;
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const today = todayToronto();
  const mine = user.profile.role === "estimator";

  let q = supabase.from("site_visits").select("*").neq("status", "cancelled").order("visit_on", { ascending: false }).limit(200);
  if (mine) q = q.or(`assigned_to.eq.${user.profile.id},created_by.eq.${user.profile.id}`);
  const [{ data: rows }, { data: bidRows }] = await Promise.all([
    q,
    supabase.from("bids").select("id, name, address").not("stage", "in", "(won,lost)").order("created_at", { ascending: false }).limit(100),
  ]);
  const visits = (rows ?? []) as SiteVisit[];
  const todo = visits.filter((v) => v.status === "scheduled").sort((a, b) => (a.visit_on < b.visit_on ? -1 : 1));
  const done = visits.filter((v) => v.status === "done").slice(0, 25);

  const card = (v: SiteVisit, i: number) => {
    const started = Boolean(v.form);
    return (
      <Link key={v.id} href={`/v/${v.id}`} className="cc-card cc-in" style={{ display: "grid", gap: 3, textDecoration: "none", color: "inherit", "--i": Math.min(i, 12) } as React.CSSProperties}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <b>{v.title}</b>
          <span style={{ display: "flex", gap: 6 }}>
            {v.status === "done" ? <Tag color="lime">report ready</Tag> : started ? <Tag color="amber">in progress</Tag> : v.visit_on < today ? <Tag color="amber">overdue</Tag> : <Tag color="amber">to do</Tag>}
          </span>
        </div>
        <div style={{ color: "var(--mute)", fontSize: 13 }}>
          {dayLabel(v.visit_on)}
          {v.address ? ` · ${v.address}` : ""}
        </div>
      </Link>
    );
  };

  return (
    <div>
      <NewVisitForm companyId={user.profile.company_id} me={user.profile.id} today={today} bids={((bidRows ?? []) as Pick<Bid, "id" | "name" | "address">[]).map((b) => ({ id: b.id, name: b.name, address: b.address }))} />
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", margin: "18px 0 8px" }}>To do · {todo.length}</h3>
      <div style={{ display: "grid", gap: 10 }}>
        {todo.length === 0 && <div className="cc-card" style={{ color: "var(--mute)", fontSize: 13 }}>No visits waiting. Start one above.</div>}
        {todo.map(card)}
      </div>
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", margin: "22px 0 8px" }}>Finished</h3>
      <div style={{ display: "grid", gap: 10 }}>
        {done.length === 0 && <div className="cc-card" style={{ color: "var(--mute)", fontSize: 13 }}>Finished visits and their reports show up here.</div>}
        {done.map(card)}
      </div>
    </div>
  );
}

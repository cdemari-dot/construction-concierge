"use client";

import { useCallback, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayToronto } from "@/lib/today";
import { personLabel } from "@/lib/employeeNumber";

interface Site {
  id: string;
  company_id: string;
  job_number: string;
  name: string;
}
interface Person {
  id: string;
  full_name: string;
  role: string;
  employee_number?: string | null;
}
interface Open {
  id: string;
  worker_id: string;
  job_id: string;
  clock_in_at: string;
}

const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// Empty time means "right now". A typed time later than now is rejected.
function chosenTime(time: string, nowMs = Date.now()): Date | null {
  if (!time) return new Date(nowMs);
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const d = new Date(nowMs);
  d.setHours(h, m, 0, 0);
  return d.getTime() > nowMs ? null : d;
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
const missingColumn = (m: string) => /manual_(in|out)_by|shift_type|schema cache/i.test(m);

// The foreman punching crew by hand (forgot, no tablet, dead battery). Today only, at "now" or an earlier time.
export function ManualPunch({ supabase, sites, me, preferredSite }: { supabase: SupabaseClient; sites: Site[]; me: string; preferredSite?: string }) {
  const [open, setOpen] = useState(false);
  const [siteId, setSiteId] = useState(preferredSite ?? sites[0]?.id ?? "");
  const [people, setPeople] = useState<Person[]>([]);
  const [entries, setEntries] = useState<Open[]>([]);
  const [time, setTime] = useState(""); // empty = now
  const [shiftType, setShiftType] = useState<"auto" | "day" | "night">("auto");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const [p, e] = await Promise.all([
      supabase.from("profiles").select("id, full_name, role, employee_number").in("role", ["worker", "foreman"]).eq("status", "active").order("full_name"),
      supabase.from("time_entries").select("id, worker_id, job_id, clock_in_at").is("clock_out_at", null),
    ]);
    if (p.error || e.error) return setMsg({ ok: false, text: `Could not load the crew: ${(p.error ?? e.error)!.message}` });
    setPeople((p.data ?? []) as Person[]);
    setEntries((e.data ?? []) as Open[]);
  }, [supabase]);

  const site = sites.find((s) => s.id === siteId) ?? sites[0];
  if (!site) return null;

  async function punch(person: Person, entry: Open | undefined) {
    const at = chosenTime(time);
    if (!at) return setMsg({ ok: false, text: "That time is still in the future." });
    if (entry && at.getTime() < Date.parse(entry.clock_in_at)) return setMsg({ ok: false, text: `${personLabel(person)} clocked in at ${clock(entry.clock_in_at)}. Pick a later time.` });
    if (!window.confirm(`${entry ? "Clock OUT" : "Clock IN"} ${personLabel(person)} at ${hm(at)}?`)) return;
    setBusy(person.id);
    setMsg(null);

    let error: { message: string } | null;
    if (entry) {
      const patch = { clock_out_at: at.toISOString() };
      ({ error } = await supabase.from("time_entries").update({ ...patch, manual_out_by: me }).eq("id", entry.id));
      if (error && missingColumn(error.message)) ({ error } = await supabase.from("time_entries").update(patch).eq("id", entry.id));
    } else {
      const row = { company_id: site!.company_id, job_id: site!.id, worker_id: person.id, clock_in_at: at.toISOString() };
      ({ error } = await supabase.from("time_entries").insert({ ...row, manual_in_by: me, shift_type: shiftType }));
      if (error && missingColumn(error.message)) ({ error } = await supabase.from("time_entries").insert({ ...row, manual_in_by: me }));
      if (error && missingColumn(error.message)) ({ error } = await supabase.from("time_entries").insert(row));
    }
    setBusy(null);
    if (error) return setMsg({ ok: false, text: `Not saved: ${error.message}` });
    setMsg({ ok: true, text: `${personLabel(person)} clocked ${entry ? "out" : "in"} at ${hm(at)}.` });
    await load();
  }

  if (!open)
    return (
      <button
        type="button"
        className="fa-btn quiet"
        style={{ marginBottom: 14 }}
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        Punch crew in / out by hand
      </button>
    );

  return (
    <div className="cc-card cc-in" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <b>Manual punch · {todayToronto()}</b>
        <button type="button" className="cc-btn ghost sm" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      <select className="fa-job" value={site.id} onChange={(e) => setSiteId(e.target.value)} aria-label="Site">
        {sites.map((s) => (
          <option key={s.id} value={s.id}>
            {s.job_number} · {s.name}
          </option>
        ))}
      </select>
      <label style={{ display: "block", fontSize: 12.5, color: "var(--mute)", margin: "8px 0" }}>
        Time (leave empty for now)
        <input className="fa-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label style={{ display: "block", fontSize: 12.5, color: "var(--mute)", margin: "8px 0" }}>
        Shift (auto uses the clock-in time)
        <select className="fa-input" value={shiftType} onChange={(e) => setShiftType(e.target.value as "auto" | "day" | "night")}>
          <option value="auto">Auto</option>
          <option value="day">Day</option>
          <option value="night">Night</option>
        </select>
      </label>
      {msg && <div style={{ fontSize: 13, color: msg.ok ? "inherit" : "var(--red)", marginBottom: 8 }}>{msg.text}</div>}
      {people.map((p) => {
        const entry = entries.find((e) => e.worker_id === p.id);
        const where = entry && entry.job_id !== site.id ? sites.find((s) => s.id === entry.job_id)?.job_number ?? "another site" : null;
        return (
          <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, borderTop: "1px solid var(--line)", padding: "8px 0" }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{personLabel(p)}</div>
              <div style={{ fontSize: 12, color: "var(--mute)" }}>{entry ? `In since ${clock(entry.clock_in_at)}${where ? ` at ${where}` : ""}` : "Not clocked in"}</div>
            </div>
            <button type="button" className={`cc-btn sm ${entry ? "ghost" : "lime"}`} disabled={busy === p.id} onClick={() => punch(p, entry)}>
              {busy === p.id ? "…" : entry ? "Clock out" : "Clock in"}
            </button>
          </div>
        );
      })}
    </div>
  );
}

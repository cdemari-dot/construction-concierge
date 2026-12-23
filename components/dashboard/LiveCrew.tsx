"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import { createClient } from "@/lib/supabase/client";
import { Tag } from "@/components/ui/Tag";
import { personLabel } from "@/lib/employeeNumber";

export interface LiveEntry {
  id: string;
  workerId: string;
  name: string;
  jobId: string;
  jobNumber: string;
  jobName: string;
  clockInAt: string;
  lat: number | null;
  lon: number | null;
  gps: boolean;
  photo: boolean;
  geofenceOk: boolean | null;
  shiftType: "auto" | "day" | "night";
}
export interface LivePerson {
  id: string;
  full_name: string;
  role: string;
  employee_number?: string | null;
}
export interface LiveJob {
  id: string;
  company_id: string;
  job_number: string;
  name: string;
  geofence_lat: number | null;
  geofence_lon: number | null;
}

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
const stamp = (iso: string) => new Date(iso).toLocaleString("en-CA", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
const localValue = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const missingColumn = (m: string) => /manual_(in|out)_by|shift_type|schema cache/i.test(m);

// Empty means "now". A typed time must be after clock-in and not in the future.
function pick(value: string | undefined, notBefore?: string): Date | string {
  const at = value ? new Date(value) : new Date();
  if (Number.isNaN(at.getTime())) return "That time is not valid.";
  if (at.getTime() > Date.now() + 60_000) return "That time is still in the future.";
  if (notBefore && at.getTime() < Date.parse(notBefore)) return `They clocked in at ${stamp(notBefore)}. Pick a later time.`;
  return at;
}

export function LiveCrew({ entries, idle, jobs, me }: { entries: LiveEntry[]; idle: LivePerson[]; jobs: LiveJob[]; me: string | null }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [times, setTimes] = useState<Record<string, string>>({}); // empty = now
  const [inJob, setInJob] = useState(jobs[0]?.id ?? "");
  const [inTime, setInTime] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const libRef = useRef<typeof Leaflet | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const today = dayKey(new Date(now));
  const isStale = (e: LiveEntry) => dayKey(new Date(e.clockInAt)) < today || now - Date.parse(e.clockInAt) > 14 * 3600 * 1000;
  const stale = entries.filter(isStale);

  // Pins: one per person. People punched at the same spot are fanned out a little so none hides another.
  const pins = useMemo(() => {
    const seen = new Map<string, number>();
    return entries
      .filter((e) => e.lat != null && e.lon != null)
      .map((e) => {
        const k = `${(e.lat as number).toFixed(4)}:${(e.lon as number).toFixed(4)}`;
        const n = seen.get(k) ?? 0;
        seen.set(k, n + 1);
        return { e, lat: (e.lat as number) + (n % 2 ? 0.00005 : 0), lon: (e.lon as number) + n * 0.00007 };
      });
  }, [entries]);
  const frameKey = pins.map((p) => `${p.e.id}:${p.lat}:${p.lon}`).join("|");

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let disposed = false;
    let ro: ResizeObserver | null = null;
    (async () => {
      const L = await import("leaflet");
      if (disposed || !wrapRef.current) return;
      libRef.current = L;
      const map = L.map(wrap, { zoomControl: false, scrollWheelZoom: true, worldCopyJump: true }).setView([43.7, -79.4], 10);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      ro = new ResizeObserver(() => map.invalidateSize());
      ro.observe(wrap);
      setReady(true);
    })();
    return () => {
      disposed = true;
      ro?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    const L = libRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !layer) return;
    layer.clearLayers();
    for (const p of pins) {
      const on = p.e.id === selected;
      const html = `<div class="map-pin active live${on ? " on" : ""}"><i></i><span>${esc(p.e.name)}${isStale(p.e) ? " · still in" : ""}</span></div>`;
      const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "cc-map-icon", html, iconSize: [0, 0] }), title: `${p.e.name} · ${p.e.jobNumber}` });
      m.on("click", () => setSelected((cur) => (cur === p.e.id ? null : p.e.id)));
      m.addTo(layer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, frameKey, selected]);

  useEffect(() => {
    const L = libRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sel = pins.find((p) => p.e.id === selected);
    if (sel) map.flyTo([sel.lat, sel.lon], 17, { animate: !reduce, duration: 1 });
    else if (pins.length === 1) map.setView([pins[0].lat, pins[0].lon], 15, { animate: !reduce });
    else if (pins.length > 1) map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lon] as [number, number])), { padding: [48, 48], maxZoom: 16, animate: !reduce });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, frameKey, selected]);

  async function clockOut(e: LiveEntry) {
    const at = pick(times[e.id], e.clockInAt);
    if (typeof at === "string") return setMsg({ ok: false, text: at });
    if (!window.confirm(`Clock OUT ${e.name} at ${stamp(at.toISOString())}?`)) return;
    setBusy(e.id);
    setMsg(null);
    const patch = { clock_out_at: at.toISOString() };
    let { error } = await sb.from("time_entries").update({ ...patch, ...(me ? { manual_out_by: me } : {}) }).eq("id", e.id);
    if (error && missingColumn(error.message)) ({ error } = await sb.from("time_entries").update(patch).eq("id", e.id));
    setBusy(null);
    if (error) return setMsg({ ok: false, text: `Not saved: ${error.message}` });
    setMsg({ ok: true, text: `${e.name} clocked out at ${stamp(at.toISOString())}.` });
    setSelected(null);
    router.refresh();
  }

  async function clockIn(p: LivePerson) {
    const job = jobs.find((j) => j.id === inJob);
    if (!job) return setMsg({ ok: false, text: "Pick a site first." });
    const at = pick(inTime || undefined);
    if (typeof at === "string") return setMsg({ ok: false, text: at });
    if (!window.confirm(`Clock IN ${personLabel(p)} at ${job.job_number} at ${stamp(at.toISOString())}?`)) return;
    setBusy(p.id);
    setMsg(null);
    const row = { company_id: job.company_id, job_id: job.id, worker_id: p.id, clock_in_at: at.toISOString() };
    let { error } = await sb.from("time_entries").insert({ ...row, ...(me ? { manual_in_by: me } : {}) });
    if (error && missingColumn(error.message)) ({ error } = await sb.from("time_entries").insert(row));
    setBusy(null);
    if (error) return setMsg({ ok: false, text: `Not saved: ${error.message}` });
    setMsg({ ok: true, text: `${personLabel(p)} clocked in at ${job.job_number}.` });
    router.refresh();
  }

  const noPin = entries.filter((e) => e.lat == null || e.lon == null);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, alignItems: "start" }}>
      <div className="cc-card cc-in" style={{ padding: 10, position: "sticky", top: 16 }}>
        <div style={{ position: "relative", borderRadius: 20, overflow: "hidden" }}>
          <div ref={wrapRef} className="jobs-map" />
          {!ready && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--mute)", fontSize: 13, zIndex: 500 }}>Loading map…</div>}
          {ready && entries.length === 0 && (
            <div style={{ position: "absolute", left: 12, top: 12, zIndex: 900, padding: "10px 14px", borderRadius: 14, background: "var(--glass)", fontSize: 13 }}>Nobody is clocked in.</div>
          )}
        </div>
        {noPin.length > 0 && <div style={{ fontSize: 12, color: "var(--mute)", padding: "8px 6px 2px" }}>{noPin.map((e) => e.name).join(", ")}: no location on file, so not on the map.</div>}
      </div>

      <div style={{ display: "grid", gap: 14 }}>
        {msg && (
          <div className="cc-card" style={{ fontSize: 13, color: msg.ok ? "inherit" : "var(--red)" }} role="status">
            {msg.text}
          </div>
        )}

        <section className="cc-card cc-in" style={{ "--i": 1 } as React.CSSProperties}>
          <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 4 }}>
            Clocked in now · {entries.length}
          </h3>
          {stale.length > 0 && (
            <div style={{ fontSize: 12.5, color: "var(--amber)", marginBottom: 6 }}>
              {stale.length} {stale.length === 1 ? "person has" : "people have"} been in a long time. Probably forgot to punch out.
            </div>
          )}
          {entries.length === 0 && <div style={{ color: "var(--mute)", fontSize: 13 }}>Nobody is clocked in.</div>}
          {entries.map((e, i) => (
            <div
              key={e.id}
              className="cc-in"
              style={{ "--i": Math.min(i, 12), borderTop: "1px solid var(--line)", padding: "10px 0", display: "grid", gap: 6, cursor: e.lat != null ? "pointer" : "default" } as React.CSSProperties}
              onClick={() => e.lat != null && setSelected((cur) => (cur === e.id ? null : e.id))}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <div>
                  <b>{e.name}</b>
                  <div style={{ color: "var(--mute)", fontSize: 12 }}>
                    {e.jobNumber} · {e.jobName}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="mono" style={{ fontSize: 13 }}>{isStale(e) ? stamp(e.clockInAt) : `In ${clock(e.clockInAt)}`}</div>
                  <div style={{ display: "flex", gap: 4, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 2 }}>
                    {isStale(e) && <Tag color="amber">still in</Tag>}
                    {!e.photo && <Tag color="amber">by hand</Tag>}
                    {e.geofenceOk === false && <Tag color="amber">off site</Tag>}
                    {!e.gps && <Tag color="amber">no GPS</Tag>}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }} onClick={(ev) => ev.stopPropagation()}>
                <input
                  type="datetime-local"
                  className="fa-input"
                  aria-label={`Clock-out time for ${e.name}`}
                  value={times[e.id] ?? ""}
                  min={localValue(new Date(e.clockInAt))}
                  max={localValue(new Date(now))}
                  onChange={(ev) => setTimes((t) => ({ ...t, [e.id]: ev.target.value }))}
                  style={{ flex: "1 1 180px", minWidth: 0 }}
                />
                <button type="button" className="cc-btn ghost sm" disabled={busy === e.id} onClick={() => clockOut(e)}>
                  {busy === e.id ? "…" : times[e.id] ? "Clock out at that time" : "Clock out now"}
                </button>
                <select
                  aria-label={`Shift for ${e.name}`}
                  value={e.shiftType}
                  disabled={busy === e.id}
                  onChange={(ev) => {
                    const shift_type = ev.target.value as "auto" | "day" | "night";
                    setBusy(e.id);
                    void sb
                      .from("time_entries")
                      .update({ shift_type })
                      .eq("id", e.id)
                      .then(({ error }) => {
                        setBusy(null);
                        if (error) setMsg({ ok: false, text: `Shift not saved: ${error.message}` });
                        else router.refresh();
                      });
                  }}
                  className="fa-input"
                  style={{ width: "auto" }}
                >
                  <option value="auto">Shift: auto</option>
                  <option value="day">Day</option>
                  <option value="night">Night</option>
                </select>
              </div>
            </div>
          ))}
        </section>

        <section className="cc-card cc-in" style={{ "--i": 2 } as React.CSSProperties}>
          <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginBottom: 8 }}>Not clocked in · {idle.length}</h3>
          {jobs.length === 0 ? (
            <div style={{ color: "var(--mute)", fontSize: 13 }}>No active jobs to clock anyone into.</div>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <select className="fa-job" value={inJob} onChange={(ev) => setInJob(ev.target.value)} aria-label="Site to clock into" style={{ flex: "1 1 180px" }}>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.job_number} · {j.name}
                  </option>
                ))}
              </select>
              <input type="datetime-local" className="fa-input" aria-label="Clock-in time" value={inTime} max={localValue(new Date(now))} onChange={(ev) => setInTime(ev.target.value)} style={{ flex: "1 1 180px", minWidth: 0 }} />
            </div>
          )}
          {idle.map((p) => (
            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, borderTop: "1px solid var(--line)", padding: "8px 0" }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{personLabel(p)}</div>
                <div style={{ fontSize: 12, color: "var(--mute)", textTransform: "capitalize" }}>{p.role}</div>
              </div>
              <button type="button" className="cc-btn lime sm" disabled={busy === p.id || jobs.length === 0} onClick={() => clockIn(p)}>
                {busy === p.id ? "…" : "Clock in"}
              </button>
            </div>
          ))}
          {idle.length === 0 && <div style={{ color: "var(--mute)", fontSize: 13 }}>Everyone is clocked in.</div>}
        </section>
      </div>
    </div>
  );
}

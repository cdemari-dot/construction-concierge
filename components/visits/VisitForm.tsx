"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getCurrentPosition } from "@/lib/geo";
import { toJpeg } from "@/lib/toJpeg";
import { Tag } from "@/components/ui/Tag";
import { STARTERS, choicesFor, cleanSections, copyStarter, progress, type Answer, type Answers, type Question, type Section } from "@/lib/visits/form";

export interface TemplateOpt {
  id: string;
  name: string;
  trade: string | null;
  shared: boolean;
  sections: Section[];
}
export interface PhotoRow {
  id: string;
  path: string;
  caption: string | null;
  area: string | null;
  url: string | null;
  gps: boolean;
}
export interface VisitData {
  id: string;
  company_id: string;
  title: string;
  address: string | null;
  visit_on: string;
  notes: string | null;
  status: "scheduled" | "done" | "cancelled";
  template_id: string | null;
  form: unknown;
  answers: Answers | null;
  contact_name: string | null;
  contact_phone: string | null;
  summary: string | null;
  started_at: string | null;
  lat: number | null;
}

type SaveState = "idle" | "saving" | "saved" | "error";

function QuestionView({ q, a, onChange }: { q: Question; a: Answer | undefined; onChange: (next: Answer) => void }) {
  const [noteOpen, setNoteOpen] = useState(Boolean(a?.note));
  const v = a?.v;
  const set = (val: Answer["v"]) => onChange({ ...a, v: val });
  const choices = choicesFor(q);
  return (
    <div style={{ borderTop: "1px solid var(--line)", padding: "12px 0" }}>
      <div style={{ fontWeight: 600, fontSize: 14.5, marginBottom: 6 }}>{q.label}</div>
      {q.help && <div className="fa-help" style={{ marginBottom: 6 }}>{q.help}</div>}
      {q.type === "select" && (
        <select className="fa-job" value={typeof v === "string" ? v : ""} onChange={(e) => set(e.target.value || null)} aria-label={q.label}>
          <option value="">Choose…</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          {typeof v === "string" && v && !choices.includes(v) && <option value={v}>{v}</option>}
        </select>
      )}
      {(q.type === "multi" || q.type === "yesno") && (
        <div className="fa-chips">
          {choices.map((c) => {
            const on = q.type === "multi" ? Array.isArray(v) && v.includes(c) : v === c;
            return (
              <button
                key={c}
                type="button"
                className={`fa-chip ${on ? "on" : ""}`}
                aria-pressed={on}
                onClick={() => {
                  if (q.type === "yesno") return set(on ? null : c);
                  const cur = Array.isArray(v) ? v : [];
                  set(on ? cur.filter((x) => x !== c) : [...cur, c]);
                }}
              >
                {c}
              </button>
            );
          })}
        </div>
      )}
      {q.type === "text" && <input className="fa-input" value={typeof v === "string" ? v : ""} onChange={(e) => set(e.target.value)} aria-label={q.label} />}
      {q.type === "number" && (
        <input
          className="fa-input"
          type="number"
          inputMode="decimal"
          value={typeof v === "number" ? v : ""}
          onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}
          aria-label={q.label}
        />
      )}
      {q.type === "date" && <input className="fa-input" type="date" value={typeof v === "string" ? v : ""} onChange={(e) => set(e.target.value || null)} aria-label={q.label} />}
      {noteOpen ? (
        <input className="fa-input" style={{ marginTop: 8, padding: "10px 14px" }} placeholder="Note (optional)" value={a?.note ?? ""} onChange={(e) => onChange({ ...a, note: e.target.value })} aria-label={`Note for ${q.label}`} />
      ) : (
        <button type="button" className="cc-btn ghost sm" style={{ marginTop: 8 }} onClick={() => setNoteOpen(true)}>
          Add a note
        </button>
      )}
    </div>
  );
}

export function VisitForm({ visit, templates, photos: initialPhotos, me }: { visit: VisitData; templates: TemplateOpt[]; photos: PhotoRow[]; me: string }) {
  const sb = useMemo(() => createClient(), []);
  const [form, setForm] = useState<Section[] | null>(() => (visit.form ? cleanSections(visit.form) : null));
  const [picking, setPicking] = useState(false);
  const [answers, setAnswers] = useState<Answers>(visit.answers ?? {});
  const [summary, setSummary] = useState(visit.summary ?? "");
  const [contactName, setContactName] = useState(visit.contact_name ?? "");
  const [contactPhone, setContactPhone] = useState(visit.contact_phone ?? "");
  const [status, setStatus] = useState(visit.status);
  const [photos, setPhotos] = useState<PhotoRow[]>(initialPhotos);
  const [save, setSave] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [hasLocation, setHasLocation] = useState(visit.lat != null);
  const patch = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const libRef = useRef<HTMLInputElement>(null);
  const done = status === "done";

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = patch.current;
    if (Object.keys(p).length === 0) return;
    patch.current = {};
    const { error: err } = await sb.from("site_visits").update(p).eq("id", visit.id);
    if (err) {
      patch.current = { ...p, ...patch.current };
      setSave("error");
      setError(`Not saved yet: ${err.message}`);
    } else if (Object.keys(patch.current).length === 0) {
      setSave("saved");
      setError(null);
    }
  }, [sb, visit.id]);

  const queue = useCallback(
    (p: Record<string, unknown>) => {
      patch.current = { ...patch.current, ...p };
      setSave("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  // Send what is waiting when the phone is put away or the page is left.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  async function stampLocation() {
    if (hasLocation) return;
    const g = await getCurrentPosition(null, null, 0);
    if (g.lat != null && g.lon != null) {
      setHasLocation(true);
      queue({ lat: g.lat, lon: g.lon });
    }
  }

  function choose(sections: Section[], templateId: string | null) {
    setForm(sections);
    setPicking(false);
    queue({ form: sections, template_id: templateId, ...(visit.started_at ? {} : { started_at: new Date().toISOString() }) });
    void stampLocation();
  }

  function setAnswer(q: Question, next: Answer) {
    setAnswers((cur) => {
      const merged = { ...cur, [q.id]: next };
      queue({ answers: merged });
      return merged;
    });
  }

  async function addPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    const list = Array.from(files);
    const g = await getCurrentPosition(null, null, 0);
    for (let i = 0; i < list.length; i++) {
      setUploading(`Uploading photo ${i + 1} of ${list.length}…`);
      try {
        const blob = await toJpeg(list[i]);
        const path = `${visit.company_id}/${visit.id}/${Date.now()}-${i}.jpg`;
        const up = await sb.storage.from("visit-photos").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw new Error(up.error.message);
        const { data, error: err } = await sb
          .from("visit_photos")
          .insert({ company_id: visit.company_id, visit_id: visit.id, path, lat: g.lat, lon: g.lon, created_by: me })
          .select("id")
          .single();
        if (err || !data) {
          await sb.storage.from("visit-photos").remove([path]);
          throw new Error(err?.message ?? "could not save the photo");
        }
        setPhotos((cur) => [...cur, { id: data.id as string, path, caption: null, area: null, url: URL.createObjectURL(blob), gps: g.lat != null }]);
      } catch (e) {
        setError(`Photo ${i + 1} did not upload: ${e instanceof Error ? e.message : "unknown error"}`);
        break;
      }
    }
    setUploading(null);
    if (g.lat != null && !hasLocation) void stampLocation();
  }

  async function updatePhoto(id: string, changes: { caption?: string | null; area?: string | null }) {
    setPhotos((cur) => cur.map((p) => (p.id === id ? { ...p, ...changes } : p)));
    const { error: err } = await sb.from("visit_photos").update(changes).eq("id", id);
    if (err) setError(`Not saved: ${err.message}`);
  }

  async function removePhoto(p: PhotoRow) {
    if (!window.confirm("Delete this photo?")) return;
    const { error: err } = await sb.from("visit_photos").delete().eq("id", p.id);
    if (err) return setError(`Not deleted: ${err.message}`);
    await sb.storage.from("visit-photos").remove([p.path]);
    setPhotos((cur) => cur.filter((x) => x.id !== p.id));
  }

  async function finish() {
    const pr = form ? progress(form, answers) : { answered: 0, total: 0 };
    const left = pr.total - pr.answered;
    if (left > 0 && !window.confirm(`${left} question${left === 1 ? " is" : "s are"} still blank. Finish the visit anyway?`)) return;
    await flush();
    const { error: err } = await sb.from("site_visits").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", visit.id);
    if (err) return setError(`Not saved: ${err.message}`);
    setStatus("done");
  }

  async function reopen() {
    const { error: err } = await sb.from("site_visits").update({ status: "scheduled", completed_at: null }).eq("id", visit.id);
    if (err) return setError(`Not saved: ${err.message}`);
    setStatus("scheduled");
  }

  const pr = form ? progress(form, answers) : { answered: 0, total: 0 };
  const mine = templates.filter((t) => !t.shared);
  const shared = templates.filter((t) => t.shared);

  const picker = (
    <div className="cc-card cc-in" style={{ display: "grid", gap: 10 }}>
      <b>What kind of visit is this?</b>
      <div className="fa-help">Pick the question list to walk through. You can change or build your own under Question templates.</div>
      {mine.length > 0 && <div className="fa-label" style={{ margin: "6px 0 0" }}>Your templates</div>}
      {mine.map((t, i) => (
        <button key={t.id} type="button" className="cc-card cc-in" style={{ textAlign: "left", "--i": i } as React.CSSProperties} onClick={() => choose(cleanSections(t.sections), t.id)}>
          <b>{t.name}</b>
          <div style={{ color: "var(--mute)", fontSize: 12.5 }}>{t.trade || "Custom"}</div>
        </button>
      ))}
      {shared.length > 0 && <div className="fa-label" style={{ margin: "6px 0 0" }}>Shared by your company</div>}
      {shared.map((t, i) => (
        <button key={t.id} type="button" className="cc-card cc-in" style={{ textAlign: "left", "--i": i } as React.CSSProperties} onClick={() => choose(cleanSections(t.sections), t.id)}>
          <b>{t.name}</b>
          <div style={{ color: "var(--mute)", fontSize: 12.5 }}>{t.trade || "Custom"}</div>
        </button>
      ))}
      <div className="fa-label" style={{ margin: "6px 0 0" }}>Starter lists</div>
      {STARTERS.map((s, i) => (
        <button key={s.key} type="button" className="cc-card cc-in" style={{ textAlign: "left", "--i": i } as React.CSSProperties} onClick={() => choose(copyStarter(s), null)}>
          <b>{s.name}</b>
          <div style={{ color: "var(--mute)", fontSize: 12.5 }}>{s.blurb}</div>
        </button>
      ))}
      {form && (
        <button type="button" className="cc-btn ghost" onClick={() => setPicking(false)}>
          Keep the current questions
        </button>
      )}
    </div>
  );

  return (
    <div style={{ display: "grid", gap: 14, paddingBottom: 90 }}>
      <div className="cc-card cc-in" style={{ display: "grid", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <h1 className="display" style={{ fontSize: 22 }}>{visit.title}</h1>
          {done ? <Tag color="lime">finished</Tag> : <Tag color="amber">in progress</Tag>}
        </div>
        <div style={{ color: "var(--mute)", fontSize: 13 }}>
          {new Date(`${visit.visit_on}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
          {visit.address && (
            <>
              {" · "}
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(visit.address)}`} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>
                {visit.address}
              </a>
            </>
          )}
        </div>
        {visit.notes && <div style={{ fontSize: 13 }}>Office note: {visit.notes}</div>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 6 }}>
          <input
            className="fa-input"
            placeholder="On-site contact"
            value={contactName}
            aria-label="On-site contact"
            onChange={(e) => {
              setContactName(e.target.value);
              queue({ contact_name: e.target.value.trim() || null });
            }}
          />
          <input
            className="fa-input"
            placeholder="Contact phone"
            type="tel"
            value={contactPhone}
            aria-label="Contact phone"
            onChange={(e) => {
              setContactPhone(e.target.value);
              queue({ contact_phone: e.target.value.trim() || null });
            }}
          />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5, color: "var(--mute)" }}>
          <span role="status">
            {save === "saving" && "Saving…"}
            {save === "saved" && "Saved"}
            {save === "idle" && "Changes save by themselves."}
            {save === "error" && "Not saved. Check your signal."}
          </span>
          <a className="cc-btn ghost sm" href={`/api/visit-pdf/${visit.id}`} target="_blank" rel="noreferrer">
            Preview report (PDF)
          </a>
        </div>
        {error && <div className="fa-err">{error}</div>}
      </div>

      {!form || picking ? (
        picker
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 13, color: "var(--mute)" }}>
              {pr.answered} of {pr.total} answered
            </span>
            <button
              type="button"
              className="cc-btn ghost sm"
              onClick={() => {
                if (Object.keys(answers).length === 0 || window.confirm("Switch question list? Answers to questions that are not in the new list stay saved but are hidden.")) setPicking(true);
              }}
            >
              Change question list
            </button>
          </div>
          {form.map((s, si) => {
            const sp = progress([s], answers);
            return (
              <details key={s.id} open={si === 0} className="cc-card cc-in" style={{ "--i": Math.min(si, 12) } as React.CSSProperties}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8, fontWeight: 700 }}>
                  <span>{s.title}</span>
                  <span style={{ color: "var(--mute)", fontWeight: 500, fontSize: 12.5 }}>
                    {sp.answered}/{sp.total}
                  </span>
                </summary>
                <div style={{ marginTop: 6 }}>
                  {s.questions.map((q) => (
                    <QuestionView key={q.id} q={q} a={answers[q.id]} onChange={(next) => setAnswer(q, next)} />
                  ))}
                </div>
              </details>
            );
          })}
        </>
      )}

      {form && !picking && (
        <>
          <section className="cc-card cc-in" style={{ display: "grid", gap: 10 }}>
            <b>Photos</b>
            <div className="fa-help">Each photo is stamped with where it was taken. Add a caption so the report says what it shows.</div>
            <input ref={camRef} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
            <input ref={libRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="cc-btn lime" disabled={Boolean(uploading)} onClick={() => camRef.current?.click()}>
                Take a photo
              </button>
              <button type="button" className="cc-btn ghost" disabled={Boolean(uploading)} onClick={() => libRef.current?.click()}>
                Add from library
              </button>
            </div>
            {uploading && <div style={{ fontSize: 13, color: "var(--mute)" }} role="status">{uploading}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
              {photos.map((p, i) => (
                <div key={p.id} className="cc-card cc-in" style={{ padding: 8, display: "grid", gap: 6, "--i": Math.min(i, 12) } as React.CSSProperties}>
                  {p.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.url} alt={p.caption || `Visit photo ${i + 1}`} loading="lazy" style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 12 }} />
                  ) : (
                    <div style={{ aspectRatio: "4 / 3", display: "grid", placeItems: "center", color: "var(--mute)", fontSize: 12 }}>Photo saved</div>
                  )}
                  <input
                    className="fa-input"
                    style={{ padding: "8px 12px" }}
                    placeholder="Caption"
                    defaultValue={p.caption ?? ""}
                    aria-label="Photo caption"
                    onBlur={(e) => {
                      const val = e.target.value.trim() || null;
                      if (val !== (p.caption ?? null)) void updatePhoto(p.id, { caption: val });
                    }}
                  />
                  <select className="fa-job" value={p.area ?? ""} aria-label="Photo area" onChange={(e) => void updatePhoto(p.id, { area: e.target.value || null })}>
                    <option value="">Area (optional)</option>
                    {(form ?? []).map((s) => (
                      <option key={s.id} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    {p.gps ? <Tag color="lime">GPS</Tag> : <Tag color="amber">no GPS</Tag>}
                    <button type="button" className="cc-btn ghost sm" onClick={() => void removePhoto(p)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="cc-card cc-in" style={{ display: "grid", gap: 8 }}>
            <b>Notes from the walk-through</b>
            <textarea
              className="fa-input"
              rows={6}
              placeholder="Anything else the office or the crew should know."
              value={summary}
              aria-label="Notes from the walk-through"
              onChange={(e) => {
                setSummary(e.target.value);
                queue({ summary: e.target.value });
              }}
            />
          </section>

          <section className="cc-card cc-in" style={{ display: "grid", gap: 8 }}>
            {done ? (
              <>
                <b>This visit is finished.</b>
                <a className="cc-btn lime" href={`/api/visit-pdf/${visit.id}`} target="_blank" rel="noreferrer" style={{ textAlign: "center" }}>
                  Open the report (PDF)
                </a>
                <button type="button" className="cc-btn ghost" onClick={() => void reopen()}>
                  Reopen to add more
                </button>
              </>
            ) : (
              <>
                <b>All done on site?</b>
                <button type="button" className="fa-btn go" onClick={() => void finish()}>
                  Finish visit and make the report
                </button>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}


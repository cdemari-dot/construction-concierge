"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { TYPE_LABEL, cleanSections, newId, type QType, type Question, type Section } from "@/lib/visits/form";

const move = <T,>(list: T[], i: number, by: number): T[] => {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

function QuestionEditor({ q, first, last, onChange, onMove, onRemove }: { q: Question; first: boolean; last: boolean; onChange: (q: Question) => void; onMove: (by: number) => void; onRemove: () => void }) {
  // Typing a choice list needs the raw text (trailing newlines included); it is cleaned when saving.
  const [optText, setOptText] = useState((q.options ?? []).join("\n"));
  const pick = q.type === "select" || q.type === "multi";
  return (
    <div style={{ borderTop: "1px solid var(--line)", padding: "12px 0", display: "grid", gap: 8 }}>
      <input className="fa-input" style={{ padding: "10px 14px" }} placeholder="Question" value={q.label} aria-label="Question" onChange={(e) => onChange({ ...q, label: e.target.value })} />
      <select
        className="fa-job"
        value={q.type}
        aria-label="Answer type"
        onChange={(e) => {
          const type = e.target.value as QType;
          onChange({ ...q, type, options: type === "select" || type === "multi" ? q.options ?? optText.split("\n") : undefined });
        }}
      >
        {(Object.keys(TYPE_LABEL) as QType[]).map((t) => (
          <option key={t} value={t}>
            {TYPE_LABEL[t]}
          </option>
        ))}
      </select>
      {pick && (
        <label style={{ display: "grid", gap: 4, fontSize: 12.5, color: "var(--mute)" }}>
          Choices, one per line
          <textarea
            className="fa-input"
            rows={Math.min(8, Math.max(3, optText.split("\n").length + 1))}
            value={optText}
            onChange={(e) => {
              setOptText(e.target.value);
              onChange({ ...q, options: e.target.value.split("\n") });
            }}
          />
        </label>
      )}
      <input className="fa-input" style={{ padding: "8px 14px" }} placeholder="Hint shown under the question (optional)" value={q.help ?? ""} aria-label="Hint" onChange={(e) => onChange({ ...q, help: e.target.value })} />
      <div style={{ display: "flex", gap: 6 }}>
        <button type="button" className="cc-btn ghost sm" disabled={first} onClick={() => onMove(-1)} aria-label="Move up">
          Up
        </button>
        <button type="button" className="cc-btn ghost sm" disabled={last} onClick={() => onMove(1)} aria-label="Move down">
          Down
        </button>
        <button type="button" className="cc-btn ghost sm" onClick={onRemove}>
          Remove
        </button>
      </div>
    </div>
  );
}

export function TemplateEditor({ id, initial }: { id: string; initial: { name: string; trade: string; shared: boolean; sections: Section[]; canShare: boolean } }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [name, setName] = useState(initial.name);
  const [trade, setTrade] = useState(initial.trade);
  const [shared, setShared] = useState(initial.shared);
  const [sections, setSections] = useState<Section[]>(initial.sections);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const edit = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setDirty(true);
    setMsg(null);
  };
  const setSection = (si: number, s: Section) => edit(setSections)(sections.map((x, i) => (i === si ? s : x)));

  async function save() {
    if (!name.trim()) return setMsg({ ok: false, text: "Give the list a name." });
    setBusy(true);
    const clean = cleanSections(sections);
    const { error } = await sb
      .from("visit_templates")
      .update({ name: name.trim(), trade: trade.trim() || null, shared, sections: clean, updated_at: new Date().toISOString() })
      .eq("id", id);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: `Not saved: ${error.message}` });
    setSections(clean);
    setDirty(false);
    setMsg({ ok: true, text: "Saved. New visits will use these questions. Visits already started keep theirs." });
    router.refresh();
  }

  return (
    <div style={{ display: "grid", gap: 14, paddingBottom: 90 }}>
      <div className="cc-card cc-in" style={{ display: "grid", gap: 8 }}>
        <input className="fa-input" placeholder="List name" value={name} aria-label="List name" onChange={(e) => edit(setName)(e.target.value)} />
        <input className="fa-input" placeholder="Trade (demolition, abatement, ...)" value={trade} aria-label="Trade" onChange={(e) => edit(setTrade)(e.target.value)} />
        {initial.canShare && (
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5 }}>
            <input type="checkbox" checked={shared} onChange={(e) => edit(setShared)(e.target.checked)} />
            Share this list with everyone at the company
          </label>
        )}
      </div>

      {sections.map((s, si) => (
        <div key={s.id} className="cc-card cc-in" style={{ "--i": Math.min(si, 12) } as React.CSSProperties}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input className="fa-input" style={{ flex: "1 1 200px", padding: "10px 14px", fontWeight: 700 }} value={s.title} aria-label="Section title" placeholder="Section title" onChange={(e) => setSection(si, { ...s, title: e.target.value })} />
            <button type="button" className="cc-btn ghost sm" disabled={si === 0} onClick={() => edit(setSections)(move(sections, si, -1))}>
              Up
            </button>
            <button type="button" className="cc-btn ghost sm" disabled={si === sections.length - 1} onClick={() => edit(setSections)(move(sections, si, 1))}>
              Down
            </button>
            <button
              type="button"
              className="cc-btn ghost sm"
              onClick={() => {
                if (s.questions.length === 0 || window.confirm(`Remove the section "${s.title}" and its ${s.questions.length} questions?`)) edit(setSections)(sections.filter((_, i) => i !== si));
              }}
            >
              Remove section
            </button>
          </div>
          {s.questions.map((q, qi) => (
            <QuestionEditor
              key={q.id}
              q={q}
              first={qi === 0}
              last={qi === s.questions.length - 1}
              onChange={(next) => setSection(si, { ...s, questions: s.questions.map((x, i) => (i === qi ? next : x)) })}
              onMove={(by) => setSection(si, { ...s, questions: move(s.questions, qi, by) })}
              onRemove={() => setSection(si, { ...s, questions: s.questions.filter((_, i) => i !== qi) })}
            />
          ))}
          <button type="button" className="cc-btn ghost sm" style={{ marginTop: 8 }} onClick={() => setSection(si, { ...s, questions: [...s.questions, { id: newId("q"), label: "", type: "select", options: [""] }] })}>
            Add a question
          </button>
        </div>
      ))}
      <button type="button" className="cc-btn ghost" onClick={() => edit(setSections)([...sections, { id: newId("s"), title: "New section", questions: [] }])}>
        Add a section
      </button>

      <div style={{ position: "sticky", bottom: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: 10, borderRadius: 20, background: "var(--glass)", backdropFilter: "blur(10px)" }}>
        <button type="button" className="cc-btn lime" disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? "Saving…" : dirty ? "Save changes" : "Saved"}
        </button>
        <button type="button" className="cc-btn ghost" onClick={() => router.push("/v/templates")}>
          Back
        </button>
        {msg && (
          <span role="status" style={{ fontSize: 13, color: msg.ok ? "inherit" : "var(--red)" }}>
            {msg.text}
          </span>
        )}
      </div>
    </div>
  );
}

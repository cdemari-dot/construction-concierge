"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { STARTERS, allQuestions, cleanSections, copyStarter, type Section } from "@/lib/visits/form";
import { Tag } from "@/components/ui/Tag";

export interface TemplateSummary {
  id: string;
  name: string;
  trade: string | null;
  shared: boolean;
  mine: boolean;
  sections: Section[];
}

export function TemplateList({ templates, companyId, me }: { templates: TemplateSummary[]; companyId: string; me: string }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function create(key: string, name: string, trade: string | null, sections: Section[]) {
    setBusy(key);
    setError(null);
    const { data, error: err } = await sb
      .from("visit_templates")
      .insert({ company_id: companyId, owner_id: me, name, trade, sections })
      .select("id")
      .single();
    setBusy(null);
    if (err || !data) return setError(`Not saved: ${err?.message ?? "unknown error"}`);
    router.push(`/v/templates/${data.id}`);
  }

  async function remove(t: TemplateSummary) {
    if (!window.confirm(`Delete "${t.name}"? Visits already done keep their questions and answers.`)) return;
    setBusy(t.id);
    const { error: err } = await sb.from("visit_templates").delete().eq("id", t.id);
    setBusy(null);
    if (err) return setError(`Not deleted: ${err.message}`);
    router.refresh();
  }

  const mine = templates.filter((t) => t.mine);
  const others = templates.filter((t) => !t.mine);
  const count = (t: TemplateSummary) => allQuestions(t.sections).length;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <p style={{ color: "var(--mute)", fontSize: 13.5 }}>
        Every trade asks different things on a visit. Build your own question lists here: drop-downs, tick boxes, yes/no, numbers and short answers. Copy a starter list and change anything.
      </p>
      {error && <div className="fa-err">{error}</div>}

      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)" }}>Your lists · {mine.length}</h3>
      {mine.length === 0 && <div className="cc-card" style={{ color: "var(--mute)", fontSize: 13 }}>You have no lists yet. Copy a starter below or start a blank one.</div>}
      {mine.map((t, i) => (
        <div key={t.id} className="cc-card cc-in" style={{ display: "grid", gap: 6, "--i": Math.min(i, 12) } as React.CSSProperties}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <b>{t.name}</b>
            <span style={{ display: "flex", gap: 6 }}>{t.shared && <Tag color="lime">shared with company</Tag>}</span>
          </div>
          <div style={{ color: "var(--mute)", fontSize: 12.5 }}>
            {t.trade || "Custom"} · {t.sections.length} sections · {count(t)} questions
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Link href={`/v/templates/${t.id}`} className="cc-btn lime sm">
              Edit
            </Link>
            <button type="button" className="cc-btn ghost sm" disabled={busy === t.id} onClick={() => void create(`dup-${t.id}`, `${t.name} (copy)`, t.trade, t.sections)}>
              Duplicate
            </button>
            <button type="button" className="cc-btn ghost sm" disabled={busy === t.id} onClick={() => void remove(t)}>
              Delete
            </button>
          </div>
        </div>
      ))}
      <button type="button" className="cc-btn ghost" disabled={busy === "blank"} onClick={() => void create("blank", "New question list", null, [{ id: "s1", title: "Questions", questions: [] }])}>
        Start a blank list
      </button>

      {others.length > 0 && (
        <>
          <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginTop: 8 }}>Shared by your company</h3>
          {others.map((t, i) => (
            <div key={t.id} className="cc-card cc-in" style={{ display: "grid", gap: 6, "--i": Math.min(i, 12) } as React.CSSProperties}>
              <b>{t.name}</b>
              <div style={{ color: "var(--mute)", fontSize: 12.5 }}>
                {t.trade || "Custom"} · {count(t)} questions
              </div>
              <div>
                <button type="button" className="cc-btn ghost sm" disabled={busy === `dup-${t.id}`} onClick={() => void create(`dup-${t.id}`, t.name, t.trade, t.sections)}>
                  Copy to my lists
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      <h3 style={{ fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase", color: "var(--mute)", marginTop: 8 }}>Starter lists</h3>
      {STARTERS.map((s, i) => (
        <div key={s.key} className="cc-card cc-in" style={{ display: "grid", gap: 6, "--i": Math.min(i, 12) } as React.CSSProperties}>
          <b>{s.name}</b>
          <div style={{ color: "var(--mute)", fontSize: 12.5 }}>{s.blurb}</div>
          <div>
            <button type="button" className="cc-btn ghost sm" disabled={busy === s.key} onClick={() => void create(s.key, s.name, s.trade, cleanSections(copyStarter(s)))}>
              {busy === s.key ? "Copying…" : "Copy and edit"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

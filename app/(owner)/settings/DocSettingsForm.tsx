"use client";

import { useState } from "react";
import { saveDocumentSettings } from "./actions";

const input: React.CSSProperties = { padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line2)", background: "transparent", color: "inherit", width: "100%", font: "inherit" };
const field: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12.5, color: "var(--mute)" };

export function DocSettingsForm({ initial }: { initial: { name: string; contact: string; terms: string } }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await saveDocumentSettings(v);
      setMsg("Saved.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Not saved");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="cc-card cc-in" style={{ display: "grid", gap: 12 }} onSubmit={save}>
      <label style={field}>
        Company name
        <input style={input} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required />
      </label>
      <div style={{ fontSize: 13 }}>
        Documents are headed: <b>{v.name.trim() || "Your company"} x Construction Concierge</b>
      </div>
      <label style={field}>
        Contact line under the header (address, phone, email)
        <input style={input} value={v.contact} onChange={(e) => setV({ ...v, contact: e.target.value })} />
      </label>
      <label style={field}>
        Terms printed on every T&amp;M ticket
        <textarea style={input} rows={4} value={v.terms} onChange={(e) => setV({ ...v, terms: e.target.value })} />
      </label>
      <button className="cc-btn lime" disabled={busy} type="submit">
        {busy ? "Saving…" : "Save"}
      </button>
      {msg && <div style={{ fontSize: 13 }}>{msg}</div>}
    </form>
  );
}

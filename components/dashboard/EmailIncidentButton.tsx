"use client";

import { useState, useTransition } from "react";
import { emailIncident } from "@/app/(owner)/field-reports/actions";

// Emails the full incident report PDF to an address the owner/PM types in.
export function EmailIncidentButton({ id, defaultTo }: { id: string; defaultTo: string }) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(defaultTo);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <button type="button" className="cc-btn sm" onClick={() => setOpen(true)}>
        Email report
      </button>
    );

  return (
    <form
      style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const r = await emailIncident(id, to);
          setMsg(r.message);
        });
      }}
    >
      <input
        type="email"
        required
        value={to}
        onChange={(e) => setTo(e.target.value)}
        placeholder="name@company.com"
        aria-label="Send to"
        style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid var(--line2)", background: "transparent", color: "inherit", minWidth: 220 }}
      />
      <button type="submit" className="cc-btn sm lime" disabled={pending}>
        {pending ? "Sending…" : "Send"}
      </button>
      {msg && <span style={{ fontSize: 12 }}>{msg}</span>}
    </form>
  );
}

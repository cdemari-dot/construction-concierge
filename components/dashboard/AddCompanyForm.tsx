"use client";

import { useState, useTransition } from "react";
import { addCompany } from "@/app/(owner)/admin/create";

const input: React.CSSProperties = { padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line2)", background: "transparent", color: "inherit", minWidth: 200, flex: 1 };

// New customer: company plus its owner's email. The owner sets their own password.
export function AddCompanyForm() {
  const empty = { company: "", name: "", email: "" };
  const [v, setV] = useState(empty);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const r = await addCompany(v);
          if (r.error) return setMsg({ ok: false, text: r.error });
          setMsg({ ok: true, text: `${v.company} is set up. Send ${v.email} to constructionconcierge.ai/accept-invite to choose a password.` });
          setV(empty);
        });
      }}
    >
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={input} required placeholder="Company name" aria-label="Company name" value={v.company} onChange={(e) => setV({ ...v, company: e.target.value })} />
        <input style={input} required placeholder="Owner's full name" aria-label="Owner's full name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <input style={input} required type="email" placeholder="Owner's email" aria-label="Owner's email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        <button className="cc-btn lime" type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add company"}
        </button>
      </div>
      {msg && <div style={{ marginTop: 10, fontSize: 13, color: msg.ok ? "inherit" : "var(--red)" }}>{msg.text}</div>}
    </form>
  );
}

"use client";

import { useState, useTransition } from "react";
import { givePhoneLogin } from "@/app/(owner)/team/actions";

// Adds an email to an existing (PIN-only) foreman so they can make their own login for the foreman app.
export function GivePhoneLogin({ profileId }: { profileId: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <button type="button" className="cc-btn sm" onClick={() => setOpen(true)}>
        Give phone login
      </button>
    );

  return (
    <form
      style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        setOk(false);
        start(async () => {
          const r = await givePhoneLogin(profileId, email);
          if (r.error) setMsg(r.error);
          else if (!r.emailed) setMsg(`Saved. The email was not sent: ${r.emailError ?? "unknown error"}`);
          else {
            setOk(true);
            setMsg(r.copyTo ? `Invite emailed. A copy went to ${r.copyTo}.` : "Invite emailed.");
          }
        });
      }}
    >
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="foreman's email"
        aria-label="Foreman's email"
        style={{ padding: "5px 8px", borderRadius: 10, border: "1px solid var(--line2)", background: "transparent", color: "inherit", minWidth: 200 }}
      />
      <button type="submit" className="cc-btn sm lime" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      {msg && <span style={{ color: ok ? "var(--lime)" : "var(--red)", fontSize: 11.5 }}>{msg}</span>}
    </form>
  );
}

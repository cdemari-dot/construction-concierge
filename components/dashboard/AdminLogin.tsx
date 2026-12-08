"use client";

import { useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";

const input: React.CSSProperties = { padding: "12px 14px", borderRadius: 12, border: "1px solid var(--line2)", background: "transparent", color: "inherit", width: "100%", fontSize: 16 };

// The admin's own sign-in. It stays on /admin and never leads into a company dashboard.
export function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [first, setFirst] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <form
      className="cc-card cc-in"
      style={{ maxWidth: 380, margin: "12vh auto", display: "grid", gap: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setNotice(null);
        const auth = createClient().auth;
        const { data, error } = first ? await auth.signUp({ email, password }) : await auth.signInWithPassword({ email, password });
        if (error) {
          setError(error.message);
          setBusy(false);
          return;
        }
        if (!data.session) {
          setNotice("Check that mailbox and click the confirmation link, then come back here and sign in.");
          setFirst(false);
          setBusy(false);
          return;
        }
        window.location.assign("/admin");
      }}
    >
      <Image src="/brand/logo-mark.png" alt="" width={40} height={40} />
      <h1 className="display" style={{ fontSize: 22 }}>Platform admin</h1>
      <input style={input} type="email" required autoComplete="username" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input style={input} type="password" required autoComplete={first ? "new-password" : "current-password"} minLength={first ? 10 : undefined} placeholder={first ? "Choose a password (10+ characters)" : "Password"} aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="cc-btn lime" type="submit" disabled={busy}>
        {busy ? "Working…" : first ? "Create admin password" : "Sign in to admin"}
      </button>
      {error && <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>}
      {notice && <div style={{ fontSize: 13 }}>{notice}</div>}
      <button type="button" className="cc-btn ghost sm" onClick={() => { setFirst((v) => !v); setError(null); }}>
        {first ? "I already have a password" : "First time? Create the admin password"}
      </button>
    </form>
  );
}

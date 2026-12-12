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

  return (
    <form
      className="cc-card cc-in"
      style={{ maxWidth: 380, margin: "12vh auto", display: "grid", gap: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const { error } = await createClient().auth.signInWithPassword({ email, password });
        if (error) {
          setError(error.message);
          setBusy(false);
          return;
        }
        // Full load so the new session cookie is on the next document request.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- soft navigation can render /admin before the session cookie is stored
        window.location.assign("/admin");
      }}
    >
      <Image src="/brand/logo-mark.png" alt="" width={40} height={40} />
      <h1 className="display" style={{ fontSize: 22 }}>Platform admin</h1>
      <input style={input} type="email" required autoComplete="username" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input style={input} type="password" required autoComplete="current-password" placeholder="Password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="cc-btn lime" type="submit" disabled={busy}>
        {busy ? "Signing in…" : "Sign in to admin"}
      </button>
      {error && <div style={{ color: "var(--red)", fontSize: 13 }}>{error}</div>}
    </form>
  );
}

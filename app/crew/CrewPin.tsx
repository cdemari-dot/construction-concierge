"use client";

import { useState } from "react";
import { PinPad } from "@/components/kiosk/PinPad";
import { pinSignIn } from "./actions";

export function CrewPin({ notice }: { notice: string | null }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(notice);
  const [busy, setBusy] = useState(false);

  async function digit(n: number) {
    if (busy || pin.length >= 4) return;
    const next = pin + n;
    setPin(next);
    if (next.length < 4) return;
    setBusy(true);
    setError(null);
    try {
      const r = await pinSignIn(next);
      if (!r?.error) {
        // Full load so the session cookie is on the next document request.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- soft navigation can render /m before the new session cookie is stored
        window.location.assign("/m");
        return;
      }
      setError(r.error);
    } catch {
      setError("Could not sign in. Try again.");
    }
    setPin("");
    setBusy(false);
  }

  return (
    <div className="cc-card" style={{ maxWidth: 420, margin: "6vh auto", padding: 22 }}>
      <PinPad pin={pin} onDigit={digit} onClear={() => setPin("")} onBackspace={() => setPin((p) => p.slice(0, -1))} error={error} title="Crew sign in" message={busy ? "Signing in…" : "Type your 4-digit PIN"} icon="home" />
      <p style={{ textAlign: "center", fontSize: 13, margin: "18px 0 0" }}>
        <a href="/login?next=%2Fm">Have an email login? Sign in</a>
      </p>
    </div>
  );
}

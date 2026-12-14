"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export function QrLink({ path, origin, label, hint, secret }: { path: string; origin: string; label: string; hint?: string; secret?: boolean }) {
  const [copied, setCopied] = useState(false);
  // Origin comes from the request, so the first paint is already an absolute URL.
  // A relative path does not open the site when a phone scans it.
  const url = origin ? `${origin}${path}` : "";

  return (
    <div className="cc-card" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ background: "#fff", padding: 8, borderRadius: 10, lineHeight: 0, width: 128, height: 128 }}>
        {url ? <QRCodeSVG value={url} size={112} /> : null}
      </div>
      <div style={{ flex: 1, minWidth: 180 }}>
        <b>{label}</b>
        {hint && <div style={{ color: "var(--mute)", fontSize: 12, marginTop: 2 }}>{hint}</div>}
        <div className="mono" style={{ fontSize: 11, color: "var(--mute)", margin: "8px 0", wordBreak: "break-all" }}>
          {secret ? "Setup code, valid 24 hours" : path}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {!secret && (
            <a className="cc-btn lime sm" href={path} target="_blank" rel="noopener noreferrer">
              Open
            </a>
          )}
          <button
            className="cc-btn ghost sm"
            type="button"
            disabled={!url}
            onClick={async () => {
              if (!url) return;
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </div>
    </div>
  );
}

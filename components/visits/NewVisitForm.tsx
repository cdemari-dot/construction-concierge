"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export interface BidOption {
  id: string;
  name: string;
  address: string | null;
}

// Start a walk-through that was not on the schedule (or schedule one for later). Saved straight to the
// database from the phone, so it works the same after a deploy as before it.
export function NewVisitForm({ companyId, me, today, bids }: { companyId: string; me: string; today: string; bids: BidOption[] }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [address, setAddress] = useState("");
  const [bidId, setBidId] = useState("");
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open)
    return (
      <button type="button" className="fa-btn go" style={{ width: "100%", marginBottom: 14 }} onClick={() => setOpen(true)}>
        Start a new visit
      </button>
    );

  async function create() {
    if (!title.trim()) return setError("Give the visit a name, like the client or the building.");
    setBusy(true);
    setError(null);
    const { data, error: err } = await sb
      .from("site_visits")
      .insert({
        company_id: companyId,
        title: title.trim(),
        address: address.trim() || null,
        bid_id: bidId || null,
        visit_on: date || today,
        assigned_to: me,
        created_by: me,
      })
      .select("id")
      .single();
    setBusy(false);
    if (err || !data) return setError(`Not saved: ${err?.message ?? "unknown error"}`);
    router.push(`/v/${data.id}`);
  }

  return (
    <div className="cc-card cc-in" style={{ marginBottom: 14, display: "grid", gap: 8 }}>
      <b>New visit</b>
      {error && <div className="fa-err">{error}</div>}
      <input className="fa-input" placeholder="Visit name (client, building)" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Visit name" />
      <input className="fa-input" placeholder="Site address" value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Site address" />
      {bids.length > 0 && (
        <select
          className="fa-job"
          value={bidId}
          aria-label="Bid this visit is for"
          onChange={(e) => {
            setBidId(e.target.value);
            const b = bids.find((x) => x.id === e.target.value);
            if (b) {
              if (!title.trim()) setTitle(b.name);
              if (!address.trim() && b.address) setAddress(b.address);
            }
          }}
        >
          <option value="">Not for a bid (yet)</option>
          {bids.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
      <input className="fa-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Visit date" />
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="cc-btn lime" disabled={busy} onClick={create}>
          {busy ? "Creating…" : "Create and open"}
        </button>
        <button type="button" className="cc-btn ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

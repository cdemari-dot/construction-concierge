"use client";

import { useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { toJpeg } from "@/lib/toJpeg";
import { setBillReceipt } from "@/app/(owner)/finance/actions";

// Attach a photo or PDF of the receipt to a bill, or open the one already attached.
export function BillReceipt({ billId, companyId, url }: { billId: string; companyId: string; url: string | null }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const pick = (file: File | undefined) => {
    if (!file) return;
    start(async () => {
      setError(null);
      try {
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
        if (!isPdf && !file.type.startsWith("image/")) throw new Error("Choose a photo or a PDF.");
        if (file.size > 15 * 1024 * 1024) throw new Error("That file is over 15 MB.");
        const body: Blob = isPdf ? file : await toJpeg(file);
        const path = `${companyId}/${billId}/${Date.now()}.${isPdf ? "pdf" : "jpg"}`;
        const up = await createClient().storage.from("bill-receipts").upload(path, body, { contentType: isPdf ? "application/pdf" : "image/jpeg" });
        if (up.error) throw new Error(/bucket/i.test(up.error.message) ? "Receipts are not switched on yet: run migration 0032_bill_receipts.sql in Supabase." : up.error.message);
        await setBillReceipt(billId, path);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed");
      }
    });
  };

  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      {url && <a className="cc-btn ghost sm" href={url} target="_blank" rel="noreferrer">Receipt</a>}
      <button type="button" className="cc-btn ghost sm" disabled={pending} onClick={() => ref.current?.click()}>
        {pending ? "Uploading…" : url ? "Replace" : "Attach receipt"}
      </button>
      <input ref={ref} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <span style={{ color: "var(--red)", fontSize: 11.5 }}>{error}</span>}
    </span>
  );
}

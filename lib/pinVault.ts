import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseServiceRoleKey } from "@/lib/supabase/env";

// Crew PINs and kiosk codes the owner can read again on Team. Only ciphertext reaches the database
// (table pin_vault, Owner/PM only). The key comes from the server's secret, so the browser never has it.
const key = () => createHash("sha256").update(`cc-pin-vault:${supabaseServiceRoleKey}`).digest();

export function sealPin(pin: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(pin, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function openPin(sealed: string): string | null {
  try {
    const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch {
    return null; // wrong key (rotated) or damaged: the owner just makes a new PIN
  }
}

// Best effort: if the table has not been created yet, PINs still work, they are just not shown later.
export async function rememberPin(supabase: SupabaseClient, companyId: string, profileId: string, pin: string) {
  if (!supabaseServiceRoleKey) return;
  await supabase.from("pin_vault").upsert({ profile_id: profileId, company_id: companyId, pin_enc: sealPin(pin), updated_at: new Date().toISOString() }, { onConflict: "profile_id" });
}

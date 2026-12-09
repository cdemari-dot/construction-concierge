import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseServiceRoleKey } from "@/lib/supabase/env";

// Signed notes that say "this device belongs to company X". Two uses:
//   a setup link (short-lived, shown as a QR on the dashboard) and the cookie left on the device.
export type DeviceKind = "phone" | "tablet" | "device" | "foreman";
export const PIN_EMAIL_DOMAIN = "pin.constructionconcierge.ai";
export const DEVICE_COOKIE = "cc-device";

const sign = (body: string) => createHmac("sha256", `cc-device:${supabaseServiceRoleKey}`).update(body).digest("base64url");

export function makeToken(companyId: string, kind: DeviceKind, ttlSeconds: number): string {
  const body = `${companyId}.${kind}.${Math.floor(Date.now() / 1000) + ttlSeconds}`;
  return `${body}.${sign(body)}`;
}

export function readToken(token: string | undefined | null, kind: DeviceKind): string | null {
  if (!token || !supabaseServiceRoleKey) return null;
  const [companyId, k, exp, mac] = token.split(".");
  if (!mac || k !== kind || Number(exp) < Date.now() / 1000) return null;
  const want = Buffer.from(sign(`${companyId}.${k}.${exp}`));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got) ? companyId : null;
}

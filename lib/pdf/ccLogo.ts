import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

let cached: Promise<Uint8Array | null> | null = null;

// The Construction Concierge mark shipped with the app (public/brand/logo-mark.png).
// Read from disk so a PDF never depends on a network fetch of our own logo.
export function loadCcMark(): Promise<Uint8Array | null> {
  if (!cached) {
    cached = readFile(path.join(process.cwd(), "public", "brand", "logo-mark.png"))
      .then((buf) => new Uint8Array(buf))
      .catch(() => null);
  }
  return cached;
}

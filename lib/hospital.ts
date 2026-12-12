import { distanceMeters } from "@/lib/geo";

export interface Hospital {
  name: string;
  address: string | null;
  phone: string | null;
  lat: number;
  lon: number;
  distanceM: number;
  emergency: boolean;
}

export interface OverpassEl {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

// Tagged as having an emergency department, but not where you take an injured adult worker.
const NOT_FOR_WORKPLACE_INJURY = /mental health|addiction|psychiatr|sick children|children['’]s|\bkids\b|pediatric|paediatric/i;

// The closest hospital with an emergency department among the map results. A hospital marked as having
// none is never used; an unmarked one only if no marked one was found.
export function pickHospital(els: OverpassEl[], lat: number, lon: number): Hospital | null {
  const list: Hospital[] = [];
  for (const e of els) {
    const la = e.lat ?? e.center?.lat;
    const lo = e.lon ?? e.center?.lon;
    const t = e.tags ?? {};
    if (la == null || lo == null || !t.name || t.emergency === "no" || NOT_FOR_WORKPLACE_INJURY.test(t.name)) continue;
    const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
    list.push({
      name: t.name,
      address: [street, t["addr:city"]].filter(Boolean).join(", ") || null,
      phone: t.phone ?? t["contact:phone"] ?? null,
      lat: la,
      lon: lo,
      distanceM: Math.round(distanceMeters(lat, lon, la, lo)),
      emergency: t.emergency === "yes",
    });
  }
  const er = list.filter((h) => h.emergency);
  return (er.length ? er : list).sort((a, b) => a.distanceM - b.distanceM)[0] ?? null;
}

// Free public map servers; the second is used when the first is busy.
const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

async function query(q: string): Promise<OverpassEl[]> {
  let failure: unknown;
  for (const url of SERVERS) {
    try {
      const res = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`Hospital lookup returned ${res.status}`);
      return ((await res.json()).elements ?? []) as OverpassEl[];
    } catch (e) {
      failure = e;
    }
  }
  throw failure;
}

// Nearest hospital to a point, from OpenStreetMap (Overpass, free, no key). Widens the search if nothing
// is close. Every result in range is fetched: a capped list can leave out the nearest one.
export async function fetchNearestHospital(lat: number, lon: number): Promise<Hospital | null> {
  for (const radius of [25000, 80000]) {
    const hit = pickHospital(await query(`[out:json][timeout:20];nwr["amenity"="hospital"](around:${radius},${lat},${lon});out center tags;`), lat, lon);
    if (hit) return hit;
  }
  return null;
}

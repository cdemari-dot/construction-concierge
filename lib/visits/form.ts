// Site-visit question templates: shapes, cleaning, answer formatting, and the starter library.
// Pure functions only (no React, no Supabase) so the app and the PDF share them and they can be tested.

export type QType = "select" | "multi" | "yesno" | "text" | "number" | "date";

export interface Question {
  id: string;
  label: string;
  type: QType;
  /** Choices for select / multi. yesno has fixed choices. */
  options?: string[];
  help?: string;
}
export interface Section {
  id: string;
  title: string;
  questions: Question[];
}
export type AnswerValue = string | string[] | number | null;
export interface Answer {
  v?: AnswerValue;
  note?: string;
}
export type Answers = Record<string, Answer>;

export const YESNO = ["Yes", "No", "Not sure"] as const;
export const TYPE_LABEL: Record<QType, string> = {
  select: "Drop-down (pick one)",
  multi: "Tick boxes (pick several)",
  yesno: "Yes / No / Not sure",
  text: "Short answer",
  number: "Number",
  date: "Date",
};

let counter = 0;
/** A short id that is unique enough inside one template. */
export function newId(prefix = "q"): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

const TYPES: QType[] = ["select", "multi", "yesno", "text", "number", "date"];

/** Turns whatever is stored (or typed) into clean sections: trimmed text, unique ids, no empty choices. */
export function cleanSections(input: unknown): Section[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const uniq = (id: unknown, prefix: string) => {
    let v = typeof id === "string" && id.trim() ? id.trim() : newId(prefix);
    while (seen.has(v)) v = newId(prefix);
    seen.add(v);
    return v;
  };
  const out: Section[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw as Record<string, unknown>;
    const questions: Question[] = [];
    for (const rq of Array.isArray(s.questions) ? s.questions : []) {
      if (!rq || typeof rq !== "object") continue;
      const q = rq as Record<string, unknown>;
      const label = String(q.label ?? "").trim();
      if (!label) continue;
      const type = TYPES.includes(q.type as QType) ? (q.type as QType) : "text";
      const options =
        type === "select" || type === "multi"
          ? [...new Set((Array.isArray(q.options) ? q.options : []).map((o) => String(o).trim()).filter(Boolean))]
          : undefined;
      const help = String(q.help ?? "").trim();
      questions.push({ id: uniq(q.id, "q"), label, type, ...(options ? { options } : {}), ...(help ? { help } : {}) });
    }
    const title = String(s.title ?? "").trim();
    if (!title && questions.length === 0) continue;
    out.push({ id: uniq(s.id, "s"), title: title || "Questions", questions });
  }
  return out;
}

export function allQuestions(sections: Section[]): Question[] {
  return sections.flatMap((s) => s.questions);
}

export function choicesFor(q: Question): string[] {
  return q.type === "yesno" ? [...YESNO] : (q.options ?? []);
}

export function isAnswered(a: Answer | undefined): boolean {
  if (!a) return false;
  const v = a.v;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string" && v.trim()) return true;
  return false;
}

/** The answer as one line of text, for the report. Empty string when unanswered. */
export function answerText(q: Question, a: Answer | undefined): string {
  if (!a) return "";
  const v = a.v;
  let main = "";
  if (Array.isArray(v)) main = v.join(", ");
  else if (typeof v === "number") main = Number.isFinite(v) ? String(v) : "";
  else if (typeof v === "string") main = v.trim();
  const note = (a.note ?? "").trim();
  if (main && note) return `${main}. ${note}`;
  return main || note;
}

export function progress(sections: Section[], answers: Answers): { answered: number; total: number } {
  const qs = allQuestions(sections);
  return { answered: qs.filter((q) => isAnswered(answers[q.id]) || Boolean(answers[q.id]?.note?.trim())).length, total: qs.length };
}

// ---------------------------------------------------------------------------------------------
// Starter library. These are copied into the person's own templates, where they can change
// anything: questions, choices, order. A visit keeps its own frozen copy of what was asked.
// ---------------------------------------------------------------------------------------------

const q = (id: string, label: string, type: QType, options?: string[], help?: string): Question => ({
  id,
  label,
  type,
  ...(options ? { options } : {}),
  ...(help ? { help } : {}),
});

const siteLogistics = (): Section => ({
  id: "logistics",
  title: "Site logistics",
  questions: [
    q("hours", "Working hours allowed", "select", ["Normal day hours (7 am to 5 pm)", "Evenings only", "Overnight only", "Weekends only", "Restricted windows (see note)", "No restrictions"]),
    q("noise", "Noise restrictions", "select", ["None", "City by-law hours only", "Quiet hours, noisy work limited", "No noisy work during business hours", "Building rules (see note)"]),
    q("container", "Container / bin placement", "select", ["On site (driveway or yard)", "On the street (permit needed)", "Parking lot", "Loading dock", "Inside the building", "No room, haul-away only"]),
    q("bin_size", "Bin size needed", "select", ["10 yard", "14 yard", "20 yard", "30 yard", "40 yard", "Mixed sizes"]),
    q("truck", "Truck access", "select", ["Full access (tractor-trailer)", "Straight truck only", "Bin truck only", "Small vehicles only", "Restricted (see note)"]),
    q("elevator", "Elevator", "select", ["No elevator", "Freight elevator, booking required", "Freight elevator, no booking", "Passenger elevator only", "Elevator out of service"]),
    q("elevator_booking", "Elevator booking: who books it and how far ahead?", "text"),
    q("dock", "Loading dock", "select", ["None", "Available", "Booking required", "Shared with other tenants"]),
    q("parking", "Parking for the crew", "select", ["On site", "Street parking", "Paid lot nearby", "None nearby"]),
    q("street_permit", "Street / road occupancy permit", "select", ["Not needed", "Needed, client gets it", "Needed, we get it", "Not sure"]),
    q("power", "Power", "select", ["Available on site", "We bring a generator", "None", "Not sure"]),
    q("water", "Water", "select", ["Available on site", "We bring water", "None", "Not sure"]),
    q("washrooms", "Washrooms for the crew", "select", ["Existing washrooms usable", "Provided by client", "Portable toilet needed"]),
    q("access", "Access to the site", "select", ["Open site", "Keys provided", "Fob or pass needed", "Escort required", "Lockbox"]),
    q("occupancy", "Is the building occupied?", "select", ["Vacant", "Partly occupied", "Fully occupied"]),
    q("neighbours", "Neighbours to be careful of", "multi", ["Residential", "Commercial", "School or daycare", "Hospital or care home", "None"]),
    q("insurance", "Insurance requirements", "select", ["Standard certificate", "Additional insured", "Higher limits", "Not sure"]),
    q("start", "Earliest start date or schedule limits", "text"),
  ],
});

const protection = (): Section => ({
  id: "protection",
  title: "Protection and disposal",
  questions: [
    q("hoarding", "Hoarding or barriers needed", "yesno"),
    q("floors", "Floor and path protection needed", "yesno"),
    q("dust", "Dust control", "select", ["Standard", "Containment", "Negative air", "Sealed, hospital grade"]),
    q("utilities", "Utilities to disconnect before work", "multi", ["Electrical", "Gas", "Water", "Sewer", "HVAC", "Fire alarm or sprinklers", "Telecom"]),
    q("disposal", "Disposal", "select", ["Bin to landfill", "Sorted for recycling", "Hazardous waste stream", "Client keeps the material"]),
  ],
});

const wrapUp = (): Section => ({
  id: "wrapup",
  title: "Wrap-up",
  questions: [
    q("risk", "Overall risk", "select", ["Low", "Medium", "High"]),
    q("crew", "Crew size estimate", "number"),
    q("days", "Duration estimate (working days)", "number"),
    q("followup", "Follow-up needed", "text"),
  ],
});

export interface StarterTemplate {
  key: string;
  name: string;
  trade: string;
  blurb: string;
  sections: Section[];
}

export const STARTERS: StarterTemplate[] = [
  {
    key: "logistics",
    name: "Site logistics (any trade)",
    trade: "General",
    blurb: "Working hours, noise, bins, elevator, access, power and water. Start here for any trade.",
    sections: [siteLogistics(), wrapUp()],
  },
  {
    key: "demolition",
    name: "Demolition walk-through",
    trade: "Demolition",
    blurb: "Logistics plus structure, services, shoring and method.",
    sections: [
      siteLogistics(),
      {
        id: "structure",
        title: "The building",
        questions: [
          q("type", "Structure type", "select", ["Wood frame", "Steel", "Concrete", "Masonry", "Mixed"]),
          q("storeys", "Storeys", "number"),
          q("area", "Area to be demolished (sq ft)", "number"),
          q("structural", "Structural concerns", "yesno"),
          q("shoring", "Shoring or bracing needed", "yesno"),
          q("method", "Demolition method", "select", ["By hand", "Mechanical", "Mixed"]),
          q("equipment", "Equipment access for machines", "select", ["Good", "Tight (small machines only)", "None, hand work only"]),
          q("hazmat_survey", "Hazardous materials survey on file", "yesno"),
          q("salvage", "Items the client wants salvaged", "text"),
        ],
      },
      protection(),
      wrapUp(),
    ],
  },
  {
    key: "abatement",
    name: "Abatement / hazmat visit",
    trade: "Abatement",
    blurb: "Logistics plus suspect materials, containment, decon and waste.",
    sections: [
      siteLogistics(),
      {
        id: "hazmat",
        title: "Suspect materials",
        questions: [
          q("materials", "Materials suspected or known", "multi", ["Asbestos: floor tile", "Asbestos: drywall compound or texture", "Asbestos: pipe or duct insulation", "Vermiculite", "Lead paint", "Mould", "Silica", "PCBs or mercury"]),
          q("survey", "Designated substances survey on file", "yesno"),
          q("containment", "Containment type", "select", ["None", "Glove bag", "Mini enclosure", "Full enclosure", "Negative air"]),
          q("decon", "Decon unit location", "text"),
          q("air", "Air monitoring by", "select", ["Us", "Client's consultant", "Third party", "Not decided"]),
          q("notice", "Notice to the Ministry of Labour required", "yesno"),
          q("waste", "Hazardous waste route", "text"),
        ],
      },
      protection(),
      wrapUp(),
    ],
  },
  {
    key: "stripout",
    name: "Interior strip-out",
    trade: "Demolition",
    blurb: "Logistics plus ceilings, walls, floors and mechanical.",
    sections: [
      siteLogistics(),
      {
        id: "interior",
        title: "What is coming out",
        questions: [
          q("floors_n", "Number of floors", "number"),
          q("ceilings", "Ceiling type", "multi", ["Suspended tile", "Drywall", "Plaster", "Exposed"]),
          q("walls", "Wall finishes", "multi", ["Drywall", "Plaster and lath", "Block", "Glass partitions", "Millwork"]),
          q("flooring", "Flooring", "multi", ["Carpet", "Vinyl tile", "Hardwood", "Ceramic tile", "Concrete topping"]),
          q("mechanical", "Mechanical and electrical to remove", "text"),
          q("sprinklers", "Sprinklers", "select", ["None", "Keep live", "Drain and remove"]),
          q("fixtures", "Fixtures and furniture to remove", "text"),
        ],
      },
      protection(),
      wrapUp(),
    ],
  },
];

/** A fresh, editable copy of a starter, with new ids so nothing is shared with the starter. */
export function copyStarter(s: StarterTemplate): Section[] {
  return JSON.parse(JSON.stringify(s.sections)) as Section[];
}

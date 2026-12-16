import "server-only";

// Reads a vendor bill (PDF or photo) with Claude and returns the fields for a new bill.
// It only suggests: the owner checks the form before anything is saved.
export interface BillGuess {
  vendor_name: string;
  description: string;
  amount: number | null; // total payable, tax included
  due_date: string | null; // YYYY-MM-DD
  bill_date: string | null;
  bill_number: string;
  job_hint: string; // a job number, PO or site reference printed on the bill
  already_paid: boolean;
  notes: string; // anything unclear the owner should check
}

const MODEL = process.env.BILL_READER_MODEL || "claude-sonnet-5-5";

// Structured output: the reply is JSON in exactly this shape.
const SCHEMA = {
    type: "object",
    additionalProperties: false,
    properties: {
      vendor_name: { type: "string", description: "Who is being paid (the company that issued the bill), not the customer." },
      description: { type: "string", description: "A short plain description of what was bought, under 120 characters." },
      amount: { anyOf: [{ type: "number" }, { type: "null" }], description: "Total amount payable including tax, in dollars. null if not shown." },
      due_date: { anyOf: [{ type: "string" }, { type: "null" }], description: "Payment due date as YYYY-MM-DD, or null if none is printed." },
      bill_date: { anyOf: [{ type: "string" }, { type: "null" }], description: "Bill or invoice date as YYYY-MM-DD, or null." },
      bill_number: { type: "string", description: "The vendor's invoice or bill number, or an empty string." },
      job_hint: { type: "string", description: "Any job number, PO number, project, or site address printed on it, or an empty string." },
      already_paid: { type: "boolean", description: "True only if the document clearly says PAID or shows a zero balance due." },
      notes: { type: "string", description: "Anything unclear or worth checking (several amounts, a handwritten change, poor scan). Empty if none." },
    },
    required: ["vendor_name", "description", "amount", "due_date", "bill_date", "bill_number", "job_hint", "already_paid", "notes"],
};

type Fetch = typeof fetch;

// What went wrong, in words the owner can act on.
function explain(status: number, body: string): string {
  if (/credit balance/i.test(body)) return "The Anthropic account has no credit. Add credit under Billing at console.anthropic.com, then try again.";
  if (status === 401) return "The Anthropic key was rejected. Check ANTHROPIC_API_KEY in Vercel, then redeploy.";
  if (status === 403) return "The Anthropic key is not allowed to do this. Check its workspace and permissions.";
  if (status === 429) return "The reader is busy, try again in a minute.";
  let detail = "";
  try {
    detail = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? "";
  } catch {}
  return `The reader failed (${status}). ${detail.slice(0, 160)}`.trim();
}

export async function readBill(bytes: Uint8Array, mediaType: string, apiKey: string, fetchImpl: Fetch = fetch): Promise<BillGuess> {
  const data = Buffer.from(bytes).toString("base64");
  const file =
    mediaType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: mediaType, data } };
  const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      // Room for the model's thinking as well as the answer.
      max_tokens: 8000,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      // If a safety check declines the request, the API retries it on another model.
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: [
            file,
            { type: "text", text: "This is a bill or receipt the contractor has to pay. Read it and record the details. Use only what is printed; never guess an amount or date. Ontario bills show HST: the amount to record is the total including HST." },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(50000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    console.error("read-bill: Claude API", res.status, t.slice(0, 600));
    throw new Error(explain(res.status, t));
  }
  const body = (await res.json()) as { stop_reason?: string; content?: { type: string; text?: string }[] };
  const text = body.content?.filter((c) => c.type === "text").pop()?.text;
  let input: Record<string, unknown> | null = null;
  if (body.stop_reason === "end_turn" && text) {
    try {
      input = JSON.parse(text) as Record<string, unknown>;
    } catch {}
  }
  if (!input) {
    console.error("read-bill: no usable reply", body.stop_reason);
    throw new Error("Could not read that file. Enter the bill by hand.");
  }

  const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const amount = typeof input.amount === "number" && Number.isFinite(input.amount) && input.amount > 0 ? Math.round(input.amount * 100) / 100 : null;
  return {
    vendor_name: str(input.vendor_name, 200),
    description: str(input.description, 300),
    amount,
    due_date: date(input.due_date),
    bill_date: date(input.bill_date),
    bill_number: str(input.bill_number, 100),
    job_hint: str(input.job_hint, 200),
    already_paid: input.already_paid === true,
    notes: str(input.notes, 300),
  };
}

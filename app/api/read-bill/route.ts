import { getCurrentUser } from "@/lib/auth/session";
import { readBill } from "@/lib/billReader";

export const maxDuration = 60;

const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];

// Owner/PM uploads a bill; Claude reads it and the form is pre-filled. Nothing is saved here.
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  if (user.profile.role !== "owner" && user.profile.role !== "pm") return Response.json({ error: "Only the owner or a PM can do this." }, { status: 403 });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return Response.json({ error: "not_configured" }, { status: 503 });

  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a file." }, { status: 400 });
  if (!TYPES.includes(file.type)) return Response.json({ error: "Use a PDF or a photo (JPEG or PNG)." }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return Response.json({ error: "That file is over 4 MB. Use a smaller scan or a photo." }, { status: 413 });

  try {
    return Response.json({ bill: await readBill(new Uint8Array(await file.arrayBuffer()), file.type, key), companyId: user.profile.company_id });
  } catch (e) {
    console.error("read-bill failed", e instanceof Error ? e.message : e, file.type, file.size);
    return Response.json({ error: e instanceof Error ? e.message : "Could not read that file." }, { status: 502 });
  }
}

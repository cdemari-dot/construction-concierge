import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { buildVisitPdf } from "@/lib/visitPdf";
import { pdfInlineResponse } from "@/lib/pdf/response";

export const maxDuration = 60;

// The report for one site visit, as a PDF. Every read uses the signed-in user's own Supabase client, so RLS keeps
// the visit, its photos and the company logo inside their company. Owner, PM and estimator only.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSupabaseConfigured) return new Response("Supabase is not configured", { status: 503 });
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!["owner", "pm", "estimator"].includes(user.profile.role)) return new Response("Not allowed", { status: 403 });
  const { id } = await params;
  try {
    const pdf = await buildVisitPdf(await createClient(), id);
    return pdfInlineResponse(pdf.bytes, pdf.filename);
  } catch (e) {
    console.error("visit-pdf failed", e instanceof Error ? e.message : e);
    return new Response(e instanceof Error ? e.message : "Could not build the report", { status: 404 });
  }
}

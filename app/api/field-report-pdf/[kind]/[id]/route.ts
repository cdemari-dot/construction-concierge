import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { buildDailyLogPdf, buildExtraPdf } from "@/lib/fieldReportPdf";
import { pdfInlineResponse } from "@/lib/pdf/response";

// Download one field report as a PDF. The signed-in user's Supabase client is used for every
// read, so RLS keeps the row, the logo, and the photos inside the caller's company.
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  if (!isSupabaseConfigured) return new Response("Supabase is not configured", { status: 503 });
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { kind, id } = await params;
  if (kind !== "log" && kind !== "extra") return new Response("Unknown report", { status: 404 });

  const supabase = await createClient();
  try {
    const pdf = kind === "log" ? await buildDailyLogPdf(supabase, id) : await buildExtraPdf(supabase, id);
    return pdfInlineResponse(pdf.bytes, pdf.filename);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Could not build the PDF", { status: 404 });
  }
}

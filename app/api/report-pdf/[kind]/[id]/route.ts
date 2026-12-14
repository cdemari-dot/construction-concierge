import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { buildDailyLogPdf, buildExtraPdf } from "@/lib/reportPdf";
import { pdfInlineResponse } from "@/lib/pdf/response";

// Download a daily log or extra as a PDF. RLS limits it to the caller's company.
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  if (!isSupabaseConfigured) return new Response("Supabase is not configured", { status: 503 });
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { kind, id } = await params;
  const build = kind === "log" ? buildDailyLogPdf : kind === "extra" ? buildExtraPdf : null;
  if (!build) return new Response("Unknown report", { status: 404 });
  const supabase = await createClient();
  try {
    const { bytes, filename } = await build(supabase, id);
    return pdfInlineResponse(bytes, filename);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Could not build the PDF", { status: 404 });
  }
}

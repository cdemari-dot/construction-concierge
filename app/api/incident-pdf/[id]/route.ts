import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { buildIncidentPdf } from "@/lib/incidentPdf";
import { pdfInlineResponse } from "@/lib/pdf/response";

// Download the full incident report PDF. RLS limits it to the caller's company.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSupabaseConfigured) return new Response("Supabase is not configured", { status: 503 });
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { id } = await params;
  const supabase = await createClient();
  try {
    const { bytes, filename } = await buildIncidentPdf(supabase, id);
    return pdfInlineResponse(bytes, filename);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Could not build the PDF", { status: 404 });
  }
}

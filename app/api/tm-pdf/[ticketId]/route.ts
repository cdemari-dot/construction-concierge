import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { buildTmPdf } from "@/lib/tmPdf";
import { pdfInlineResponse } from "@/lib/pdf/response";

// Download the full T&M ticket PDF (same file that is emailed). RLS limits it to the caller's company.
export async function GET(_req: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  if (!isSupabaseConfigured) return new Response("Supabase is not configured", { status: 503 });
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { ticketId } = await params;
  const supabase = await createClient();
  try {
    const { bytes, filename } = await buildTmPdf(supabase, ticketId);
    return pdfInlineResponse(bytes, filename);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Could not build the PDF", { status: 404 });
  }
}

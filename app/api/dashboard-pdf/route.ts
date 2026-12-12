import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/auth/session";
import { buildDashboardPdf } from "@/lib/dashboardPdf";
import { pdfInlineResponse } from "@/lib/pdf/response";

// PDF of the Command dashboard. RLS on the caller's client limits every figure to their company.
export async function GET() {
  if (!isSupabaseConfigured) return new Response("Supabase is not configured", { status: 503 });
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const supabase = await createClient();
  try {
    const pdf = await buildDashboardPdf(supabase, user.profile.company_id);
    return pdfInlineResponse(pdf.bytes, pdf.filename);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Could not build the PDF", { status: 404 });
  }
}

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { buildTmPdf } from "@/lib/tmPdf";

// Download the full T&M ticket PDF (same file that is emailed). RLS limits it to the caller's company.
export async function GET(_req: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { ticketId } = await params;
  const supabase = await createClient();
  try {
    const { bytes, filename } = await buildTmPdf(supabase, ticketId);
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Could not build the PDF", { status: 404 });
  }
}

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { buildDailyLogPdf, buildExtraPdf } from "@/lib/reportPdf";

// Download a daily log or extra as a PDF. RLS limits it to the caller's company.
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { kind, id } = await params;
  const build = kind === "log" ? buildDailyLogPdf : kind === "extra" ? buildExtraPdf : null;
  if (!build) return new Response("Unknown report", { status: 404 });
  const supabase = await createClient();
  try {
    const { bytes, filename } = await build(supabase, id);
    // Streamed so a log with many photos isn't cut off by the host's response size limit.
    return new Response(new Blob([Buffer.from(bytes)]).stream(), {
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

// A real PDF response the browser can open on desktop and mobile. Inline (not an HTML page)
// so Safari and Chrome render it in the PDF viewer, with a filename ready for Save.
export function pdfInlineResponse(bytes: Uint8Array, filename: string): Response {
  const safe = filename.replace(/["\r\n]/g, "").replace(/[^\w.\-]+/g, "_") || "field-report.pdf";
  // Streamed so a log with many photos isn't cut off by the host's response size limit.
  return new Response(new Blob([Buffer.from(bytes)]).stream(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safe}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

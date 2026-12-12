// A real PDF response the browser can open on desktop and mobile. Inline (not an HTML page)
// so Safari and Chrome render it in the PDF viewer, with a filename ready for Save.
export function pdfInlineResponse(bytes: Uint8Array, filename: string): Response {
  const safe = filename.replace(/["\r\n]/g, "").replace(/[^\w.\-]+/g, "_") || "field-report.pdf";
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safe}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

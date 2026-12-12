// Opens a real PDF in a new tab. Same control on Field Reports and the Command dashboard.
export function ExportPdfLink({ href }: { href: string }) {
  return (
    <a className="cc-btn ghost sm" href={href} target="_blank" rel="noopener">
      Export PDF
    </a>
  );
}

// Opens a real PDF in a new tab. `solid` is the filled button used in the Command header.
export function ExportPdfLink({ href, solid }: { href: string; solid?: boolean }) {
  return (
    <a className={`cc-btn sm${solid ? "" : " ghost"}`} href={href} target="_blank" rel="noopener">
      Export PDF
    </a>
  );
}

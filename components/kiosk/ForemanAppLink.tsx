import Link from "next/link";

// Shown on Crew Punch when the signed-in login can use the foreman app, so landing on the punch
// screen is never a dead end. (A kiosk or worker login can't open /m, so it gets nothing.)
export function ForemanAppLink({ role }: { role: string | undefined }) {
  if (role !== "foreman" && role !== "owner" && role !== "pm") return null;
  return (
    <Link href="/m" className="cc-btn lime" style={{ display: "block", textAlign: "center", maxWidth: 480, margin: "44px auto 10px" }}>
      Open foreman tools (no clock-in)
    </Link>
  );
}

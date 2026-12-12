import { FieldSignOut } from "@/components/field/FieldSignOut";
import { HubFX } from "@/components/ui/HubFX";

// Shared chrome only. The two apps do not share a sign-in:
// a signed-out foreman phone (/m) goes to /crew, and Crew Punch (/kiosk)
// requires its own login in the kiosk layout.
export default function FieldLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="hub" style={{ minHeight: "100vh", padding: 16 }}>
      <HubFX />
      <FieldSignOut />
      {children}
    </div>
  );
}

import type { UserRole } from "@/lib/types/database";

// Where each role lands after signing in. Field roles never see the office
// app. Foreman -> Field app; Worker (the jobsite punch-clock login) -> Crew Punch kiosk;
// Estimator -> the Site visit app (PMs and the owner can open it too, from the office menu).
export function homeFor(role: UserRole): string {
  if (role === "foreman") return "/m";
  if (role === "worker" || role === "kiosk") return "/kiosk";
  if (role === "estimator") return "/v";
  return "/dashboard";
}

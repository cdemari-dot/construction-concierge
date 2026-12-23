// Employee numbers are assigned by the database (EMP-001, EMP-002, …).
// The app only displays them; nobody types one in.

export function formatEmployeeNumber(n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error("Employee number sequence must be a positive integer");
  return `EMP-${String(n).padStart(3, "0")}`;
}

export function personLabel(person: { full_name: string; employee_number?: string | null } | null | undefined, fallback = "Unknown"): string {
  if (!person) return fallback;
  const num = person.employee_number?.trim();
  return num ? `${num} · ${person.full_name}` : person.full_name;
}

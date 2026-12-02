import type { SupabaseClient } from "@supabase/supabase-js";

// Document customization (contact line, T&M terms), kept as a small JSON file in the company's private
// logo bucket: owner/PM can write it, anyone in the company can read it.
export type DocSettings = { contact: string; terms: string };

export const docSettingsPath = (companyId: string) => `${companyId}/doc-settings.json`;

export async function loadDocSettings(supabase: SupabaseClient, companyId: string): Promise<DocSettings> {
  try {
    const { data } = await supabase.storage.from("company-logos").download(docSettingsPath(companyId));
    const j = data ? JSON.parse(await data.text()) : {};
    return { contact: String(j.contact ?? ""), terms: String(j.terms ?? "") };
  } catch {
    return { contact: "", terms: "" };
  }
}

// Every document header reads "<company> x Construction Concierge".
export const coBrand = (companyName: string | null | undefined) => `${companyName?.trim() || "Contractor"} x Construction Concierge`;

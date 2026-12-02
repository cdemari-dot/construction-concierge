"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { docSettingsPath } from "@/lib/docSettings";

export async function saveDocumentSettings(input: { name: string; contact: string; terms: string }) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (user.profile.role !== "owner" && user.profile.role !== "pm") throw new Error("Only the owner or a PM can change this.");
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("Enter your company name.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("companies").update({ name }).eq("id", user.profile.company_id).select("id");
  if (error || !data?.length) throw new Error(error?.message ?? "Company name was not saved.");
  const body = JSON.stringify({ contact: input.contact.trim().slice(0, 160), terms: input.terms.trim().slice(0, 1200) });
  const up = await supabase.storage
    .from("company-logos")
    .upload(docSettingsPath(user.profile.company_id), Buffer.from(body), { contentType: "application/json", upsert: true });
  if (up.error) throw new Error(up.error.message);
  revalidatePath("/", "layout");
}

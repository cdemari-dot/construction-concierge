"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// The database function checks that the caller is a platform admin. Errors are returned so they show in production.
export async function addCompany(input: { company: string; name: string; email: string }): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_create_company", { p_company: input.company, p_owner_name: input.name, p_owner_email: input.email });
  if (error) return { error: error.message };
  revalidatePath("/admin");
  return {};
}

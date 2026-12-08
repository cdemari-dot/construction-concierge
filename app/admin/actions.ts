"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Pause, cancel or resume a company's access. Only platform admins pass the database check.
export async function setCompanyAccess(companyId: string, status: "active" | "paused" | "cancelled", note?: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_access", { p_company_id: companyId, p_status: status, p_note: note ?? null });
  // Returned, not thrown: the live site hides the text of thrown errors.
  if (error) {
    return { error: /not authorized|permission denied/i.test(error.message) ? "This browser is no longer signed in as the admin. Reload the page and sign in again." : error.message };
  }
  revalidatePath("/admin");
  return {};
}

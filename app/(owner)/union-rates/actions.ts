"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { CLASSIFICATION_LABELS, isUnionLocal } from "@/lib/union/rates";

async function requireOwnerPm() {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (user.profile.role !== "owner" && user.profile.role !== "pm") throw new Error("Only the owner or a PM can edit union rates.");
  return user;
}

export async function saveUnionRate(formData: FormData) {
  const user = await requireOwnerPm();
  const supabase = await createClient();
  const id = String(formData.get("id") || "");
  const local = String(formData.get("union_local") || "");
  if (!isUnionLocal(local)) throw new Error("Pick Local 183 or Local 506.");
  const classification = String(formData.get("classification") || "").trim();
  if (!classification) throw new Error("Pick a classification.");
  const effective_from = String(formData.get("effective_from") || "");
  const effective_to = String(formData.get("effective_to") || "");
  if (!effective_from || !effective_to) throw new Error("Enter the effective dates.");
  const base_wage = Number(formData.get("base_wage"));
  const total_package = Number(formData.get("total_package"));
  const night_package_addon = Number(formData.get("night_package_addon"));
  const lateRaw = String(formData.get("late_night_package_addon") || "").trim();
  const late_night_package_addon = lateRaw === "" ? null : Number(lateRaw);
  if (![base_wage, total_package, night_package_addon].every((n) => Number.isFinite(n) && n >= 0)) {
    throw new Error("Enter valid dollar amounts.");
  }
  if (late_night_package_addon != null && (!Number.isFinite(late_night_package_addon) || late_night_package_addon < 0)) {
    throw new Error("Enter a valid late-night premium.");
  }

  const row = {
    company_id: user.profile.company_id,
    union_local: local,
    classification,
    classification_label: CLASSIFICATION_LABELS[classification] ?? classification,
    effective_from,
    effective_to,
    base_wage,
    total_package,
    night_package_addon,
    late_night_package_addon,
    updated_at: new Date().toISOString(),
  };

  const { error } = id
    ? await supabase.from("union_rate_schedules").update(row).eq("id", id)
    : await supabase.from("union_rate_schedules").insert(row);
  if (error) {
    if (/union_rate_schedules|schema cache/i.test(error.message)) {
      throw new Error("Union rates aren't set up yet: run migration 0036_union_labour_rates.sql in the Supabase SQL editor.");
    }
    throw new Error(error.message);
  }
  revalidatePath("/union-rates");
  revalidatePath("/team");
  revalidatePath("/jobs");
}

export async function deleteUnionRate(id: string) {
  await requireOwnerPm();
  const supabase = await createClient();
  const { error } = await supabase.from("union_rate_schedules").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/union-rates");
  revalidatePath("/team");
  revalidatePath("/jobs");
}

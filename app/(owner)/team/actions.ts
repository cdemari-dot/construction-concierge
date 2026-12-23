"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { deliverInvite } from "@/lib/email/invite";
import { rememberPin } from "@/lib/pinVault";
import type { UserRole } from "@/lib/types/database";
import { DEFAULT_CLASSIFICATION, isLabourSource, isUnionLocal } from "@/lib/union/rates";
import { schedulesFromDb } from "@/lib/union/fromDb";
import { buildPayRateWrite } from "@/lib/union/teamRate";
import type { UnionRateSchedule } from "@/lib/types/database";

const INVITE_ROLES: UserRole[] = ["owner", "pm", "foreman", "kiosk", "estimator"];

async function companyUnionSchedules(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.from("union_rate_schedules").select("*");
  return schedulesFromDb((data ?? []) as UnionRateSchedule[]);
}

async function writePayRate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  companyId: string,
  profileId: string,
  v: { labour_source: string; union_local: string | null; union_classification: string; hourly_rate: number | null },
) {
  const row = buildPayRateWrite({
    ...v,
    schedules: await companyUnionSchedules(supabase),
  });
  const { error } = await supabase.from("pay_rates").upsert(
    {
      profile_id: profileId,
      company_id: companyId,
      ...row,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "profile_id" },
  );
  if (error) {
    if (/labour_source|union_rate_schedules|schema cache/i.test(error.message)) {
      throw new Error("Union rates aren't set up yet: run migration 0036_union_labour_rates.sql in the Supabase SQL editor.");
    }
    throw new Error(error.message);
  }
}

async function companyName(supabase: Awaited<ReturnType<typeof createClient>>, companyId: string): Promise<string> {
  const { data } = await supabase.from("companies").select("name").eq("id", companyId).maybeSingle();
  return (data as { name?: string } | null)?.name?.trim() || "your company";
}

// Random 4-digit PIN that no active person in this company already uses
// (checked through verify_worker_pin, since hashes can't be compared).
async function freshPin(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    if (/^(\d)\1{3}$/.test(pin) || pin === "1234" || pin === "4321") continue;
    const { data } = await supabase.rpc("verify_worker_pin", { p_pin: pin });
    if (!data || data.length === 0) return pin;
  }
  throw new Error("Could not find a free PIN, try again");
}

// Foreman/Worker: no login, identified by PIN at the kiosk. The PIN is
// auto-generated here and hashed server-side via the set_worker_pin RPC — this
// app never stores or transmits a plaintext PIN anywhere else.
export async function addCrewMember(formData: FormData): Promise<{ name: string; pin: string; employeeNumber: string | null }> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();

  const fullName = String(formData.get("full_name"));
  const role = String(formData.get("role")) as UserRole;
  const phone = String(formData.get("phone") || "") || null;
  const rateText = String(formData.get("hourly_rate") || "").trim();
  const labourSource = String(formData.get("labour_source") || "non_union");
  const unionLocal = String(formData.get("union_local") || "");
  const unionClass = String(formData.get("union_classification") || DEFAULT_CLASSIFICATION);

  const pin = await freshPin(supabase);
  const { data: profile, error } = await supabase
    .from("profiles")
    .insert({ company_id: user.profile.company_id, full_name: fullName, role, phone })
    .select()
    .single();

  if (error) throw new Error(error.message);

  const { error: pinError } = await supabase.rpc("set_worker_pin", {
    p_profile_id: profile.id,
    p_pin: pin,
  });
  if (pinError) throw new Error(pinError.message);
  await rememberPin(supabase, user.profile.company_id, profile.id, pin);

  if (labourSource === "union" || rateText !== "") {
    const rate = rateText === "" ? null : Number(rateText);
    await writePayRate(supabase, user.profile.company_id, profile.id, {
      labour_source: labourSource,
      union_local: labourSource === "union" ? unionLocal : null,
      union_classification: unionClass || DEFAULT_CLASSIFICATION,
      hourly_rate: labourSource === "union" ? null : rate,
    });
  }

  revalidatePath("/team");
  return { name: fullName, pin, employeeNumber: (profile as { employee_number?: string | null }).employee_number ?? null };
}

// Owner/PM: real login, invited by email. Creates a placeholder profile with
// no auth_user_id yet — handle_new_auth_user claims it the moment that email
// signs up at /accept-invite — and emails them the link. The invite is kept
// even when the mailer fails, so it can be resent from Team.
export async function inviteTeamMember(formData: FormData): Promise<{ emailed: boolean; emailError?: string; copyTo?: string }> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (user.profile.role !== "owner" && user.profile.role !== "pm") throw new Error("Only the owner or a PM can invite.");
  const supabase = await createClient();

  const fullName = String(formData.get("full_name")).trim();
  const email = String(formData.get("email")).trim().toLowerCase();
  const role = String(formData.get("role")) as UserRole;
  if (!fullName) throw new Error("Enter a name.");
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) throw new Error("Enter a valid email.");
  if (!INVITE_ROLES.includes(role)) throw new Error("Pick a role.");

  const { data: others } = await supabase.from("profiles").select("full_name, email, role, auth_user_id").not("email", "is", null);
  const taken = (others ?? []).find((o) => String(o.email).toLowerCase() === email);
  if (taken?.auth_user_id) {
    throw new Error(`${email} already has a ${taken.role} login. Sign in with it and open the Field app. A second invite cannot be emailed to the same address.`);
  }
  if (taken) throw new Error(`That email is already used by ${taken.full_name}.`);

  const { data: profile, error } = await supabase
    .from("profiles")
    .insert({
      company_id: user.profile.company_id,
      full_name: fullName,
      email,
      role,
    })
    .select("id")
    .single();
  if (error || !profile) throw new Error(error?.message ?? "Could not save the invite.");

  if (role === "foreman") {
    const labourSource = String(formData.get("labour_source") || "non_union");
    const unionLocal = String(formData.get("union_local") || "");
    const unionClass = String(formData.get("union_classification") || DEFAULT_CLASSIFICATION);
    const rateText = String(formData.get("hourly_rate") || "").trim();
    if (labourSource === "union" || rateText !== "") {
      const rate = rateText === "" ? null : Number(rateText);
      await writePayRate(supabase, user.profile.company_id, profile.id, {
        labour_source: labourSource,
        union_local: labourSource === "union" ? unionLocal : null,
        union_classification: unionClass || DEFAULT_CLASSIFICATION,
        hourly_rate: labourSource === "union" ? null : rate,
      });
    }
  }

  revalidatePath("/team");
  return deliverInvite({
    role,
    fullName,
    email,
    company: await companyName(supabase, user.profile.company_id),
    inviterName: user.profile.full_name,
    replyTo: user.profile.email,
  });
}

// Sends the invite email again for someone who has not created their login yet.
export async function resendTeamInvite(profileId: string): Promise<{ emailed: boolean; emailError?: string; copyTo?: string }> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (user.profile.role !== "owner" && user.profile.role !== "pm") throw new Error("Only the owner or a PM can invite.");
  const supabase = await createClient();
  const { data: p } = await supabase.from("profiles").select("full_name, email, role, auth_user_id, status").eq("id", profileId).maybeSingle();
  if (!p?.email || p.auth_user_id) throw new Error("This person already has a login, or has no email to invite.");
  if (p.status === "inactive") throw new Error("Reactivate them before sending an invite.");
  const { data: siblings } = await supabase.from("profiles").select("role, email, auth_user_id").not("email", "is", null);
  const existing = (siblings ?? []).find((o) => String(o.email).toLowerCase() === String(p.email).toLowerCase() && o.auth_user_id);
  if (existing) {
    throw new Error(`${p.email} already has a ${existing.role} login. Sign in with it, then open the Field app. A second password email cannot be sent to the same address.`);
  }
  return deliverInvite({
    role: p.role,
    fullName: p.full_name,
    email: p.email,
    company: await companyName(supabase, user.profile.company_id),
    inviterName: user.profile.full_name,
    replyTo: user.profile.email,
  });
}

export async function changeWorkerPin(profileId: string): Promise<string> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();
  const pin = await freshPin(supabase);
  const { error } = await supabase.rpc("set_worker_pin", { p_profile_id: profileId, p_pin: pin });
  if (error) throw new Error(error.message);
  await rememberPin(supabase, user.profile.company_id, profileId, pin);
  revalidatePath("/team");
  return pin;
}

export async function resetKioskCode(profileId: string): Promise<string> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reset_kiosk_code", { p_profile_id: profileId });
  if (error) {
    if (/reset_kiosk_code|schema cache/i.test(error.message)) {
      throw new Error("Not set up yet: run migration 0025_reset_kiosk_code.sql in the Supabase SQL editor.");
    }
    throw new Error(error.message);
  }
  await rememberPin(supabase, user.profile.company_id, profileId, String(data));
  return String(data);
}

export async function deactivateCrewMember(profileId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ status: "inactive" }).eq("id", profileId);
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}

export async function reactivateCrewMember(profileId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ status: "active" }).eq("id", profileId);
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}

// Loaded cost per hour (wage plus payroll burden). Owner/PM only — enforced
// by RLS on pay_rates, not just by this app.
export async function setPayRate(profileId: string, rate: number) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (!Number.isFinite(rate) || rate < 0) throw new Error("Enter a valid hourly rate");
  const supabase = await createClient();
  const { error } = await supabase.from("pay_rates").upsert(
    { profile_id: profileId, company_id: user.profile.company_id, hourly_rate: rate, labour_source: "non_union", union_local: null, updated_at: new Date().toISOString() },
    { onConflict: "profile_id" },
  );
  if (error) throw new Error(error.message);
  revalidatePath("/team");
  revalidatePath("/jobs");
}

export async function setLabourAssignment(
  profileId: string,
  v: { labour_source: string; union_local: string | null; union_classification: string; hourly_rate: number | null },
) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  if (!isLabourSource(v.labour_source)) throw new Error("Pick non-union or union labour.");
  if (v.labour_source === "union" && !isUnionLocal(v.union_local)) throw new Error("Pick LiUNA Local 506 or Local 183.");
  const supabase = await createClient();
  await writePayRate(supabase, user.profile.company_id, profileId, v);
  revalidatePath("/team");
  revalidatePath("/jobs");
  revalidatePath("/scale");
}

// Withdraws an invite that has not been used yet (no login exists for it).
export async function cancelInvite(profileId: string) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in");
  const supabase = await createClient();
  const { data: p } = await supabase.from("profiles").select("auth_user_id, email, pin_hash").eq("id", profileId).maybeSingle();
  if (!p) throw new Error("Invite not found");
  if (p.auth_user_id) throw new Error("This person already has a login. Deactivate them instead.");
  // Someone with a PIN is an existing crew member: only withdraw the email, never delete their record.
  const { error } = p.pin_hash
    ? await supabase.from("profiles").update({ email: null }).eq("id", profileId)
    : await supabase.from("profiles").delete().eq("id", profileId);
  if (error) throw new Error(`Could not cancel the invite: ${error.message}`);
  revalidatePath("/team");
}

// Attaches an email to an existing foreman and emails them the Field app link.
// When they set a password at /accept-invite, the database links the new login
// to this same record, so their PIN and hours stay with them.
export async function givePhoneLogin(profileId: string, rawEmail: string): Promise<{ error?: string; emailed?: boolean; emailError?: string; copyTo?: string }> {
  const user = await getCurrentUser();
  if (!user || (user.profile.role !== "owner" && user.profile.role !== "pm")) return { error: "Only the owner or a PM can do this." };
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) return { error: "Enter a valid email." };
  const supabase = await createClient();
  const { data: person } = await supabase.from("profiles").select("full_name").eq("id", profileId).maybeSingle();
  const { data: others } = await supabase.from("profiles").select("full_name, email").not("email", "is", null);
  const taken = (others ?? []).find((o) => String(o.email).toLowerCase() === email);
  if (taken) return { error: `That email is already used by ${taken.full_name}.` };
  const { data, error } = await supabase
    .from("profiles")
    .update({ email })
    .eq("id", profileId)
    .eq("role", "foreman")
    .is("auth_user_id", null)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "That person already has a login or is not a foreman." };
  revalidatePath("/team");
  const sent = await deliverInvite({
    role: "foreman",
    fullName: person?.full_name ?? "there",
    email,
    company: await companyName(supabase, user.profile.company_id),
    inviterName: user.profile.full_name,
    replyTo: user.profile.email,
  });
  return sent;
}

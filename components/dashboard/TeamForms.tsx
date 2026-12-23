"use client";

import { useState, useTransition } from "react";
import { GivePhoneLogin } from "./GivePhoneLogin";
import { addCrewMember, cancelInvite, changeWorkerPin, resetKioskCode, deactivateCrewMember, reactivateCrewMember, inviteTeamMember, resendTeamInvite, setLabourAssignment } from "@/app/(owner)/team/actions";
import { LabourSourceRadios, UnionChoiceFields, UnionHourlyRateField, useEmployeeLabour } from "@/components/dashboard/UnionLabourFields";
import { DEFAULT_CLASSIFICATION, type UnionRateRow } from "@/lib/union/rates";
import type { PayRate, Profile, UserRole } from "@/lib/types/database";

const inputStyle: React.CSSProperties = {
  background: "var(--panel)",
  border: "1px solid var(--line2)",
  borderRadius: 10,
  color: "var(--text)",
  padding: "9px 10px",
  fontSize: 14,
  width: "100%",
  minWidth: 0,
};

function LabourHiddenFields({
  source,
  local,
  classification,
}: {
  source: string;
  local: string;
  classification: string;
}) {
  return (
    <>
      <input type="hidden" name="labour_source" value={source} />
      <input type="hidden" name="union_local" value={local} />
      <input type="hidden" name="union_classification" value={classification} />
    </>
  );
}

export function AddCrewForm({ schedules }: { schedules: UnionRateRow[] }) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const labour = useEmployeeLabour({ schedules });

  return (
    <form
      className="cc-card"
      style={{ display: "grid", gap: 10 }}
      action={(formData) =>
        startTransition(async () => {
          setError(null);
          try {
            const r = await addCrewMember(formData);
            setNotice(`${r.employeeNumber ? `${r.employeeNumber} · ` : ""}${r.name}'s PIN is ${r.pin}. It stays visible on this page.`);
            (document.getElementById("add-crew-form") as HTMLFormElement)?.reset();
            labour.reset();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to add crew member");
          }
        })
      }
      id="add-crew-form"
    >
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--mute)" }}>
        Add Foreman / Worker (auto PIN, no login)
      </h3>
      {error && <div style={{ color: "var(--red)", fontSize: 12.5 }}>{error}</div>}
      {notice && <div style={{ fontSize: 15, fontWeight: 700 }}>{notice}</div>}
      <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
        Employee name
        <input name="full_name" placeholder="Full name" required style={inputStyle} />
      </label>
      <LabourHiddenFields source={labour.source} local={labour.local} classification={labour.classification} />
      <LabourSourceRadios name="add-crew-labour" source={labour.source} onSource={labour.setSource} />
      {labour.source === "union" && (
        <UnionChoiceFields
          local={labour.local}
          classification={labour.classification}
          onLocal={labour.setLocal}
          onClassification={labour.setClassification}
          schedules={schedules}
        />
      )}
      <UnionHourlyRateField
        source={labour.source}
        live={labour.live}
        rateText={labour.rateText}
        onRateText={labour.setManualRate}
      />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <select name="role" style={inputStyle} defaultValue="worker">
          <option value="worker">Worker</option>
          <option value="foreman">Foreman</option>
        </select>
        <input name="phone" placeholder="Phone (optional)" style={inputStyle} />
      </div>
      <div style={{ ...inputStyle, color: "var(--mute)", display: "flex", alignItems: "center" }}>PIN and employee # made for you</div>
      <button className="cc-btn lime" type="submit" disabled={pending} style={{ justifySelf: "start" }}>
        {pending ? "Adding…" : "Add to crew"}
      </button>
    </form>
  );
}

export function InviteTeamForm({ schedules }: { schedules: UnionRateRow[] }) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [role, setRole] = useState<UserRole>("pm");
  const labour = useEmployeeLabour({ schedules });
  const needsLabour = role === "foreman";

  return (
    <form
      className="cc-card"
      style={{ display: "grid", gap: 10 }}
      action={(formData) =>
        startTransition(async () => {
          setError(null);
          setNotice(null);
          const email = String(formData.get("email"));
          const role = String(formData.get("role"));
          const manual = role === "kiosk" ? "constructionconcierge.ai/accept-invite?kiosk=1" : "constructionconcierge.ai/accept-invite";
          try {
            const sent = await inviteTeamMember(formData);
            if (sent.emailed) {
              setNotice(`Invite emailed to ${email}.${sent.copyTo ? ` A copy went to ${sent.copyTo}.` : ""}`);
            } else if (sent.copyTo) {
              setError(sent.emailError ?? `The invite was saved, and a copy went to ${sent.copyTo}.`);
            } else {
              setError(`Saved ${email}, but the email was not sent: ${sent.emailError} They can still open ${manual}.`);
            }
            (document.getElementById("invite-form") as HTMLFormElement)?.reset();
            setRole("pm");
            labour.reset();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to invite");
          }
        })
      }
      id="invite-form"
    >
      <h3 style={{ fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--mute)" }}>
        Invite Foreman / PM / Estimator / Owner (real login)
      </h3>
      {error && <div style={{ color: "var(--red)", fontSize: 12.5 }}>{error}</div>}
      {notice && <div style={{ color: "var(--lime)", fontSize: 12.5 }}>{notice}</div>}
      <label style={{ fontSize: 11.5, color: "var(--mute)", display: "grid", gap: 4 }}>
        Employee name
        <input name="full_name" placeholder="Full name" required style={inputStyle} />
      </label>
      <select name="role" style={inputStyle} value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
        <option value="pm">PM</option>
        <option value="foreman">Foreman (own login for the field app)</option>
        <option value="estimator">Estimator (own login for the Site visit app)</option>
        <option value="owner">Owner</option>
        <option value="kiosk">Kiosk login (jobsite iPad, Crew Punch)</option>
      </select>
      {needsLabour && (
        <>
          <LabourHiddenFields source={labour.source} local={labour.local} classification={labour.classification} />
          <LabourSourceRadios name="invite-labour" source={labour.source} onSource={labour.setSource} />
          {labour.source === "union" && (
            <UnionChoiceFields
              local={labour.local}
              classification={labour.classification}
              onLocal={labour.setLocal}
              onClassification={labour.setClassification}
              schedules={schedules}
            />
          )}
          <UnionHourlyRateField
            source={labour.source}
            live={labour.live}
            rateText={labour.rateText}
            onRateText={labour.setManualRate}
          />
        </>
      )}
      <div style={{ ...inputStyle, color: "var(--mute)", display: "flex", alignItems: "center" }}>People get the next employee number automatically</div>
      <input name="email" type="email" placeholder="Email" required style={inputStyle} />
      <button className="cc-btn lime" type="submit" disabled={pending} style={{ justifySelf: "start" }}>
        {pending ? "Inviting…" : "Send invite"}
      </button>
    </form>
  );
}

export function CrewRow({ profile, isSelf, rate, pin, schedules }: { profile: Profile; isSelf: boolean; rate: PayRate | null; pin: string | null; schedules: UnionRateRow[] }) {
  const [newPin, setNewPin] = useState<string | null>(null);
  const [emailed, setEmailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hasLogin = profile.role === "owner" || profile.role === "pm";
  const labour = useEmployeeLabour({
    schedules,
    initialSource: rate?.labour_source === "union" ? "union" : "non_union",
    initialLocal: rate?.union_local === "183" ? "183" : "506",
    initialClassification: rate?.union_classification || DEFAULT_CLASSIFICATION,
    initialManualRate: rate?.hourly_rate == null ? "" : String(rate.hourly_rate),
  });
  const [rateSaved, setRateSaved] = useState(false);

  return (
    <div style={{ display: "grid", gap: 8, borderTop: "1px solid var(--line)", padding: "10px 0", fontSize: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <div>
        <b>{profile.employee_number ? `${profile.employee_number} · ` : ""}{profile.full_name}</b>{" "}
        <span style={{ color: "var(--mute)" }}>
          · {profile.role}
          {profile.status === "inactive" ? " · inactive" : ""}
        </span>
        <div style={{ color: "var(--mute)", fontSize: 11.5 }}>
          {profile.email?.endsWith("@pin.constructionconcierge.ai") ? "Signs in with PIN" : profile.email ?? profile.phone ?? "no email or phone on file"}
          {((!hasLogin && profile.role !== "kiosk") || (profile.role === "kiosk" && profile.auth_user_id)) && (
            <div style={{ marginTop: 2 }}>
              {profile.role === "kiosk" ? "Login code" : "PIN"}:{" "}
              {(newPin ?? pin) ? <b style={{ fontSize: 14, letterSpacing: 2, color: "var(--text)" }}>{newPin ?? pin}</b> : <span>not stored, press New {profile.role === "kiosk" ? "login code" : "PIN"} to see it</span>}
            </div>
          )}
          {profile.email && !profile.auth_user_id && (
            <div>Waiting on their password. Use Resend email if the invite did not arrive.</div>
          )}
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {error && <span style={{ color: "var(--red)", fontSize: 11.5 }}>{error}</span>}
        {emailed && !error && <span style={{ fontSize: 11.5 }}>Email sent</span>}
        {profile.role !== "kiosk" && (
          <span className="mono" style={{ fontSize: 13 }} title="Loaded cost per hour. Union uses today's LiUNA Day Total Package. Only Owner/PM can see this.">
            {labour.rateText.trim() === "" ? <span className="cc-tag amber">no rate set</span> : `$${Number(labour.rateText).toFixed(2)}/hr`}
          </span>
        )}
        {profile.role === "kiosk" && profile.auth_user_id && (
          <>
            <button
              className="cc-btn ghost sm"
              disabled={pending}
              onClick={() => {
                if (!window.confirm("Make a new 6-digit login code for this kiosk? The old code stops working.")) return;
                startTransition(async () => {
                  setError(null);
                  try {
                    setNewPin(await resetKioskCode(profile.id));
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Failed");
                  }
                });
              }}
              type="button"
            >
              New login code
            </button>
          </>
        )}
        {!hasLogin && (
          <>
            <button
              className="cc-btn ghost sm"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  try {
                    setNewPin(await changeWorkerPin(profile.id));
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Failed");
                  }
                })
              }
              type="button"
            >
              New PIN
            </button>
          </>
        )}
        {profile.role === "foreman" && profile.status === "active" && !profile.email && !profile.auth_user_id && <GivePhoneLogin profileId={profile.id} />}
        {profile.email && !profile.auth_user_id && !isSelf && (
          <>
            <button
              className="cc-btn sm"
              disabled={pending}
              type="button"
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  setEmailed(false);
                  try {
                    const sent = await resendTeamInvite(profile.id);
                    if (sent.emailed) setEmailed(true);
                    else setError(sent.emailError ?? "Email was not sent.");
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Failed");
                  }
                })
              }
            >
              Resend email
            </button>
            <button
              className="cc-btn ghost sm"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(`Cancel the invite for ${profile.email}? They won't be able to sign up. An existing crew member keeps their PIN and hours.`)) return;
                startTransition(async () => {
                  setError(null);
                  try {
                    await cancelInvite(profile.id);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Failed");
                  }
                });
              }}
              type="button"
            >
              Cancel invite
            </button>
          </>
        )}
        {profile.status === "inactive" && (
          <button className="cc-btn sm" disabled={pending} type="button" onClick={() => startTransition(() => reactivateCrewMember(profile.id))}>
            Reactivate
          </button>
        )}
        {profile.status === "active" && !isSelf && (
          <button
            className="cc-btn ghost sm"
            disabled={pending}
            onClick={() => startTransition(() => deactivateCrewMember(profile.id))}
            type="button"
          >
            Deactivate
          </button>
        )}
      </div>
      </div>
      {profile.role !== "kiosk" && (
        <div style={{ display: "grid", gap: 8, maxWidth: 560 }}>
          <LabourSourceRadios
            name={`crew-labour-${profile.id}`}
            source={labour.source}
            onSource={(v) => {
              labour.setSource(v);
              setRateSaved(false);
            }}
          />
          {labour.source === "union" && (
            <UnionChoiceFields
              local={labour.local}
              classification={labour.classification}
              onLocal={(v) => {
                labour.setLocal(v);
                setRateSaved(false);
              }}
              onClassification={(v) => {
                labour.setClassification(v);
                setRateSaved(false);
              }}
              schedules={schedules}
            />
          )}
          <UnionHourlyRateField
            source={labour.source}
            live={labour.live}
            rateText={labour.rateText}
            onRateText={(v) => {
              labour.setManualRate(v);
              setRateSaved(false);
            }}
          />
          <button
            className="cc-btn ghost sm"
            type="button"
            disabled={pending}
            style={{ justifySelf: "start" }}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                try {
                  await setLabourAssignment(profile.id, {
                    labour_source: labour.source,
                    union_local: labour.source === "union" ? labour.local : null,
                    union_classification: labour.classification,
                    hourly_rate: labour.rateText.trim() === "" ? null : Number(labour.rateText),
                  });
                  setRateSaved(true);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed");
                }
              })
            }
          >
            {rateSaved ? "Saved" : "Save labour"}
          </button>
        </div>
      )}
    </div>
  );
}

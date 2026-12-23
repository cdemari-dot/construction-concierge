"use client";

import { useState, useTransition } from "react";
import { GivePhoneLogin } from "./GivePhoneLogin";
import { addCrewMember, cancelInvite, changeWorkerPin, resetKioskCode, deactivateCrewMember, reactivateCrewMember, inviteTeamMember, resendTeamInvite, setLabourAssignment, setPayRate } from "@/app/(owner)/team/actions";
import { UnionHourlyRateField, UnionLabourFields } from "@/components/dashboard/UnionLabourFields";
import { DEFAULT_CLASSIFICATION, type LabourSource, type UnionLocal, type UnionRateRow } from "@/lib/union/rates";
import { displayedHourlyRate } from "@/lib/union/teamRate";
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

export function AddCrewForm({ schedules }: { schedules: UnionRateRow[] }) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [source, setSource] = useState<LabourSource>("non_union");
  const [local, setLocal] = useState<UnionLocal>("506");
  const [classification, setClassification] = useState(DEFAULT_CLASSIFICATION);
  const [rateText, setRateText] = useState("");

  function resetLabour() {
    setSource("non_union");
    setLocal("506");
    setClassification(DEFAULT_CLASSIFICATION);
    setRateText("");
  }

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
            resetLabour();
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
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <input name="full_name" placeholder="Full name" required style={inputStyle} />
        <select name="role" style={inputStyle} defaultValue="worker">
          <option value="worker">Worker</option>
          <option value="foreman">Foreman</option>
        </select>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <input name="phone" placeholder="Phone (optional)" style={inputStyle} />
        <div style={{ ...inputStyle, color: "var(--mute)", display: "flex", alignItems: "center" }}>PIN and employee # made for you</div>
      </div>
      <input type="hidden" name="labour_source" value={source} />
      <input type="hidden" name="union_local" value={local} />
      <input type="hidden" name="union_classification" value={classification} />
      <UnionLabourFields
        source={source}
        local={local}
        classification={classification}
        onSource={(v) => setSource(v === "union" ? "union" : "non_union")}
        onLocal={(v) => {
          setLocal(v);
          setClassification(DEFAULT_CLASSIFICATION);
        }}
        onClassification={setClassification}
        schedules={schedules}
      />
      <UnionHourlyRateField
        source={source}
        local={local}
        classification={classification}
        schedules={schedules}
        rateText={rateText}
        onRateText={setRateText}
      />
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
  const [source, setSource] = useState<LabourSource>("non_union");
  const [local, setLocal] = useState<UnionLocal>("506");
  const [classification, setClassification] = useState(DEFAULT_CLASSIFICATION);
  const [rateText, setRateText] = useState("");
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
            setSource("non_union");
            setLocal("506");
            setClassification(DEFAULT_CLASSIFICATION);
            setRateText("");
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
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <input name="full_name" placeholder="Full name" required style={inputStyle} />
        <select name="role" style={inputStyle} value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
          <option value="pm">PM</option>
          <option value="foreman">Foreman (own login for the field app)</option>
          <option value="estimator">Estimator (own login for the Site visit app)</option>
          <option value="owner">Owner</option>
          <option value="kiosk">Kiosk login (jobsite iPad, Crew Punch)</option>
        </select>
      </div>
      <div style={{ ...inputStyle, color: "var(--mute)", display: "flex", alignItems: "center" }}>People get the next employee number automatically</div>
      <input name="email" type="email" placeholder="Email" required style={inputStyle} />
      {needsLabour && (
        <>
          <input type="hidden" name="labour_source" value={source} />
          <input type="hidden" name="union_local" value={local} />
          <input type="hidden" name="union_classification" value={classification} />
          <UnionLabourFields
            source={source}
            local={local}
            classification={classification}
            onSource={(v) => setSource(v === "union" ? "union" : "non_union")}
            onLocal={(v) => {
              setLocal(v);
              setClassification(DEFAULT_CLASSIFICATION);
            }}
            onClassification={setClassification}
            schedules={schedules}
          />
          <UnionHourlyRateField
            source={source}
            local={local}
            classification={classification}
            schedules={schedules}
            rateText={rateText}
            onRateText={setRateText}
          />
        </>
      )}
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
  const [source, setSource] = useState<LabourSource>(rate?.labour_source === "union" ? "union" : "non_union");
  const [local, setLocal] = useState<UnionLocal>(rate?.union_local === "183" ? "183" : "506");
  const [classification, setClassification] = useState(rate?.union_classification || DEFAULT_CLASSIFICATION);
  const shownRate = displayedHourlyRate({
    labour_source: source,
    union_local: local,
    union_classification: classification,
    hourly_rate: rate?.hourly_rate == null ? null : Number(rate.hourly_rate),
    schedules,
  });
  const [rateText, setRateText] = useState(
    rate?.labour_source === "union"
      ? shownRate == null
        ? ""
        : String(shownRate)
      : rate?.hourly_rate == null
        ? ""
        : String(rate.hourly_rate),
  );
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
        {profile.role !== "kiosk" && source !== "union" && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }} title="Loaded cost per hour: wage plus payroll burden. Only Owner/PM can see this.">
            {rate?.hourly_rate == null && !rateSaved && <span className="cc-tag amber">no rate set</span>}
            <span style={{ color: "var(--mute)", fontSize: 11.5 }}>$</span>
            <input
              value={rateText}
              onChange={(e) => {
                setRateText(e.target.value);
                setRateSaved(false);
              }}
              placeholder="/hr"
              inputMode="decimal"
              style={{ ...inputStyle, width: 70, padding: "5px 8px" }}
            />
            <button
              className="cc-btn ghost sm"
              disabled={pending || rateText.trim() === ""}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  try {
                    await setPayRate(profile.id, Number(rateText));
                    setRateSaved(true);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Failed");
                  }
                })
              }
              type="button"
            >
              {rateSaved ? "Saved" : "Set rate"}
            </button>
          </span>
        )}
        {profile.role !== "kiosk" && source === "union" && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }} title="LiUNA Day Total Package, filled from the union schedule. Night is detected from clock-in.">
            {shownRate == null && <span className="cc-tag amber">no rate set</span>}
            <span className="mono" style={{ fontSize: 13 }}>
              {shownRate == null ? "—" : `$${shownRate.toFixed(2)}/hr`}
            </span>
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
          <UnionLabourFields
            source={source}
            local={local}
            classification={classification}
            onSource={(v) => setSource(v === "union" ? "union" : "non_union")}
            onLocal={(v) => {
              setLocal(v);
              setClassification(DEFAULT_CLASSIFICATION);
            }}
            onClassification={setClassification}
            schedules={schedules}
          />
          <UnionHourlyRateField
            source={source}
            local={local}
            classification={classification}
            schedules={schedules}
            rateText={rateText}
            onRateText={setRateText}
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
                    labour_source: source,
                    union_local: source === "union" ? local : null,
                    union_classification: classification,
                    hourly_rate: rateText.trim() === "" ? null : Number(rateText),
                  });
                  setRateSaved(true);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed");
                }
              })
            }
          >
            Save labour
          </button>
        </div>
      )}
    </div>
  );
}

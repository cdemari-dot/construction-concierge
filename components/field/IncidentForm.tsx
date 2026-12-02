"use client";

import { useRef, useState } from "react";
import { toJpeg } from "@/lib/toJpeg";
import { SignaturePad } from "./SignaturePad";
import { createClient } from "@/lib/supabase/client";
import { Chips, Label, Notice, Title } from "./ui";

const TYPES = [
  { value: "Injury", label: "Someone hurt" },
  { value: "Near miss", label: "Near miss" },
  { value: "Hazard", label: "Hazard" },
  { value: "Damage", label: "Damage" },
  { value: "Equipment issue", label: "Equipment" },
] as const;

export function IncidentForm({ companyId, jobId, workerId }: { companyId: string; jobId: string; workerId: string }) {
  const [incidentType, setIncidentType] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [bodyPart, setBodyPart] = useState("");
  const [firstAid, setFirstAid] = useState(false);
  const [medical, setMedical] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [occurred, setOccurred] = useState(localNow);
  const blank = { location: "", people: "", firstAidBy: "", witness: "", action: "", cause: "", prevent: "", notified: "" };
  const [more, setMore] = useState(blank);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setMore((m) => ({ ...m, [k]: e.target.value }));
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [signature, setSignature] = useState<Blob | null>(null);
  const [padKey, setPadKey] = useState(0);

  // Best-effort GPS at the moment of sending; the report still goes if location is off.
  const locate = () =>
    new Promise<string>((resolve) => {
      if (!navigator.geolocation) return resolve("");
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`),
        () => resolve(""),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
      );
    });

  async function submit() {
    if (!incidentType) return;
    setBusy(true);
    setOk(null);
    setError(null);
    const supabase = createClient();
    const id = crypto.randomUUID();
    const fail = (m: string) => {
      setError(`NOT sent to the office: ${m}. Tell the office right away.`);
      setBusy(false);
    };
    const photoPaths: string[] = [];
    for (let i = 0; i < photos.length; i++) {
      const path = `${companyId}/${jobId}/${id}/${i + 1}.jpg`;
      const up = await supabase.storage.from("incident-photos").upload(path, await toJpeg(photos[i].file), { contentType: "image/jpeg" });
      if (up.error) return fail(`photo ${i + 1} did not upload (${up.error.message})`);
      photoPaths.push(path);
    }
    if (signature) {
      const up = await supabase.storage.from("signatures").upload(`${companyId}/${jobId}/incident-${id}.png`, signature, { contentType: "image/png" });
      if (up.error) return fail(`signature did not upload (${up.error.message})`);
    }
    const gps = await locate();
    const details = [
      ["Location on site", more.location],
      ["People involved", more.people],
      ["Immediate action taken", more.action],
      ["What caused it", more.cause],
      ["How to prevent it", more.prevent],
      ["Who was notified", more.notified],
      ["GPS", gps],
    ]
      .filter(([, v]) => v.trim())
      .map(([k, v]) => `${k}: ${v.trim()}`);

    const { error: e } = await supabase.from("incident_reports").insert({
      id,
      company_id: companyId,
      job_id: jobId,
      worker_id: workerId,
      incident_type: incidentType,
      occurred_at: new Date(occurred || Date.now()).toISOString(),
      description: [`What happened: ${description.trim()}`, ...details].join("\n\n"),
      body_part: incidentType === "Injury" ? bodyPart || null : null,
      first_aid_given: firstAid,
      first_aid_by: firstAid ? more.firstAidBy.trim() || null : null,
      needs_medical: medical,
      witness: more.witness.trim() || null,
      photo_paths: photoPaths,
    });
    setBusy(false);
    if (e) {
      setError(`NOT sent to the office: ${e.message}. Tell the office right away.`);
      return;
    }
    setOk("Sent to the office. Thanks for reporting it.");
    setIncidentType(null);
    setDescription("");
    setBodyPart("");
    setFirstAid(false);
    setMedical(false);
    setMore(blank);
    setOccurred(localNow());
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
    setSignature(null);
    setPadKey((k) => k + 1);
  }

  const injury = incidentType === "Injury";

  return (
    <div>
      <Title emoji="" help="Tell the office about anything that happened or almost happened. Reporting it is always the right call.">
        Report an incident
      </Title>
      <Notice ok={ok} error={error} />

      <Label>What kind?</Label>
      <Chips options={[...TYPES]} value={incidentType} onChange={setIncidentType} />

      {incidentType && (
        <>
          {injury && (
            <>
              <Label>Which body part?</Label>
              <input className="fa-input" placeholder="e.g. Left hand" value={bodyPart} onChange={(e) => setBodyPart(e.target.value)} />
              <div className="fa-chips" style={{ marginTop: 12 }}>
                <button type="button" className={`fa-chip ${firstAid ? "on" : ""}`} onClick={() => setFirstAid((v) => !v)}>
                  First aid given
                </button>
                <button type="button" className={`fa-chip ${medical ? "on" : ""}`} onClick={() => setMedical((v) => !v)}>
                  Needs a doctor
                </button>
              </div>
            </>
          )}
          {injury && firstAid && (
            <>
              <Label>Who gave first aid?</Label>
              <input className="fa-input" value={more.firstAidBy} onChange={set("firstAidBy")} />
            </>
          )}
          <Label>When did it happen?</Label>
          <input className="fa-input" type="datetime-local" value={occurred} onChange={(e) => setOccurred(e.target.value)} />
          <Label>Where on site?</Label>
          <input className="fa-input" placeholder="e.g. Level 3, north stair" value={more.location} onChange={set("location")} />
          <Label>Who was involved?</Label>
          <input className="fa-input" placeholder="Names and companies" value={more.people} onChange={set("people")} />
          <Label>Witnesses</Label>
          <input className="fa-input" value={more.witness} onChange={set("witness")} />
          <Label>What happened?</Label>
          <textarea className="fa-input" rows={4} placeholder="Tell us in your own words" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Label>What was done right away?</Label>
          <textarea className="fa-input" rows={2} value={more.action} onChange={set("action")} />
          <Label>What caused it?</Label>
          <textarea className="fa-input" rows={2} value={more.cause} onChange={set("cause")} />
          <Label>How do we stop it happening again?</Label>
          <textarea className="fa-input" rows={2} value={more.prevent} onChange={set("prevent")} />
          <Label>Who has been told?</Label>
          <input className="fa-input" placeholder="e.g. GC super, office" value={more.notified} onChange={set("notified")} />

          <Label>Photos ({photos.length}/8)</Label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {photos.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p.url} src={p.url} alt={`Photo ${i + 1}`} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} />
            ))}
            {photos.length < 8 && (
              <button type="button" className="fa-btn quiet" style={{ margin: 0, aspectRatio: "1" }} onClick={() => fileRef.current?.click()}>
                Add photo
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setPhotos((p) => [...p, { file: f, url: URL.createObjectURL(f) }]);
              e.target.value = "";
            }}
          />

          <Label>Your signature</Label>
          <SignaturePad key={padKey} onChange={setSignature} />
          <button className="fa-btn stop" disabled={busy || !description.trim()} onClick={submit} type="button">
            {busy ? "Sending…" : "Send to office"}
          </button>
        </>
      )}
    </div>
  );
}

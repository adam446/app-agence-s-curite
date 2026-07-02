import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Binoculars, Eye, UserRoundCheck } from "lucide-react";
import { api, type RiskLevel, type User } from "../lib/api";
import type { Shift, ShiftEntryRecord } from "../lib/types";

export type QuickEntryTab = "incident" | "patrol" | "access" | "observation";

const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function QuickEntry({
  shift,
  currentUser,
  embedded = false,
  onSaved,
  editingEntry,
  onCancelEdit,
  initialTab
}: {
  shift?: Shift;
  currentUser?: User;
  embedded?: boolean;
  onSaved?: () => void | Promise<void>;
  editingEntry?: ShiftEntryRecord | null;
  onCancelEdit?: () => void;
  initialTab?: QuickEntryTab;
}) {
  const [tab, setTab] = useState<QuickEntryTab>(initialTab || "incident");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [linkedShift, setLinkedShift] = useState<Shift | null>(shift || null);
  const displayTab = editingEntry ? editingEntry.kind : tab;

  useEffect(() => {
    setLinkedShift(shift || null);
  }, [shift]);

  useEffect(() => {
    if (editingEntry) setTab(editingEntry.kind);
    else if (initialTab) setTab(initialTab);
  }, [editingEntry, initialTab]);

  useEffect(() => {
    if (shift || !currentUser) return;
    api<Shift[]>("/shifts")
      .then((data) => {
        const active = data.find((item) => item.agent?.id === currentUser.id && item.status === "ACTIVE" && item.clockStatus === "CLOCKED_IN") || null;
        setLinkedShift(active);
      })
      .catch(() => setLinkedShift(null));
  }, [currentUser, shift]);

  const effectiveShift = shift || linkedShift;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setMessage("");

    const endpoint = editingEntry
      ? `/${entryRoute(editingEntry.kind)}/${editingEntry.record.id}`
      : {
          incident: "/incidents",
          patrol: "/patrols",
          access: "/access-logs",
          observation: "/observations"
        }[tab];

    const body = { ...buildPayload(displayTab, data, Boolean(editingEntry)), ...(effectiveShift && !editingEntry ? { shiftId: effectiveShift.id } : {}) };
    try {
      await api(endpoint, { method: editingEntry ? "PATCH" : "POST", body: JSON.stringify(body) });
      form.reset();
      setError("");
      setMessage(editingEntry ? "Saisie mise à jour." : "Saisie liée au quart.");
      await onSaved?.();
      if (editingEntry) onCancelEdit?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saisie impossible");
    }
  }

  return (
    <section className={embedded ? "quick-entry embedded" : "panel"}>
      {!embedded && (
        <div className="quick-entry-context">
          <strong>{effectiveShift ? effectiveShift.title : "Aucun quart lié"}</strong>
          <span>{effectiveShift ? `${effectiveShift.site} / ${effectiveShift.zone}` : "Pointage actif requis pour lier la saisie."}</span>
        </div>
      )}
      <div className="tabs">
        <button className={displayTab === "incident" ? "active" : ""} onClick={() => setTab("incident")}><AlertTriangle size={18} /> Incident</button>
        <button className={displayTab === "patrol" ? "active" : ""} onClick={() => setTab("patrol")}><Binoculars size={18} /> Ronde</button>
        <button className={displayTab === "access" ? "active" : ""} onClick={() => setTab("access")}><UserRoundCheck size={18} /> Accès</button>
        <button className={displayTab === "observation" ? "active" : ""} onClick={() => setTab("observation")}><Eye size={18} /> Observation</button>
      </div>
      <form key={editingEntry ? `${editingEntry.kind}:${editingEntry.record.id}` : tab} className="grid-form" onSubmit={submit}>
        {displayTab === "incident" && (
          <>
            <Input name="type" label="Type" defaultValue={editingEntry?.kind === "incident" ? editingEntry.record.type : ""} required />
            <Input name="location" label="Lieu" defaultValue={incidentDefaults(effectiveShift, editingEntry)} required />
            <Input name="occurredAt" label="Date et heure" type="datetime-local" defaultValue={incidentDate(editingEntry)} required />
            <RiskSelect defaultValue={editingEntry?.kind === "incident" ? editingEntry.record.riskLevel : "LOW"} />
            {editingEntry?.kind === "incident" && <label>Statut<select name="status" defaultValue={editingEntry.record.status}><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En traitement</option><option value="CLOSED">Fermé</option></select></label>}
            <Textarea name="description" label="Description" defaultValue={editingEntry?.kind === "incident" ? editingEntry.record.description : ""} />
          </>
        )}
        {displayTab === "patrol" && (
          <>
            <Input name="site" label="Site" defaultValue={editingEntry?.kind === "patrol" ? editingEntry.record.site : effectiveShift?.site || ""} required />
            <Input name="zone" label="Zone" defaultValue={editingEntry?.kind === "patrol" ? editingEntry.record.zone : effectiveShift?.zone || ""} required />
            <Input name="startedAt" label="Début" type="datetime-local" defaultValue={patrolDate(editingEntry)} required />
            <Input name="endedAt" label="Fin" type="datetime-local" defaultValue={editingEntry?.kind === "patrol" ? localDateTime(editingEntry.record.endedAt || "") : ""} />
            <Input name="checkpoints" label="Points contrôlés, séparés par virgules" defaultValue={editingEntry?.kind === "patrol" ? editingEntry.record.checkpoints.join(", ") : ""} />
            <RiskSelect defaultValue={editingEntry?.kind === "patrol" ? editingEntry.record.riskLevel : "LOW"} />
            <Textarea name="anomalies" label="Anomalies" defaultValue={editingEntry?.kind === "patrol" ? editingEntry.record.anomalies || "" : ""} />
          </>
        )}
        {displayTab === "access" && (
          <>
            <Input name="personName" label="Personne" defaultValue={editingEntry?.kind === "access" ? editingEntry.record.personName : ""} required />
            <Input name="company" label="Organisation" defaultValue={editingEntry?.kind === "access" ? editingEntry.record.company || "" : ""} />
            <Input name="reason" label="Motif" defaultValue={editingEntry?.kind === "access" ? editingEntry.record.reason : ""} required />
            <Input name="zone" label="Zone" defaultValue={editingEntry?.kind === "access" ? editingEntry.record.zone : effectiveShift?.zone || ""} required />
            <Input name="enteredAt" label="Entrée" type="datetime-local" defaultValue={accessDate(editingEntry)} required />
            <Input name="exitedAt" label="Sortie" type="datetime-local" defaultValue={editingEntry?.kind === "access" ? localDateTime(editingEntry.record.exitedAt || "") : ""} />
            <RiskSelect defaultValue={editingEntry?.kind === "access" ? editingEntry.record.riskLevel : "LOW"} />
            <label className="check"><input name="validated" type="checkbox" defaultChecked={editingEntry?.kind === "access" ? editingEntry.record.validated : false} /> Validé</label>
          </>
        )}
        {displayTab === "observation" && (
          <>
            <Input name="category" label="Catégorie" defaultValue={editingEntry?.kind === "observation" ? editingEntry.record.category : ""} required />
            <Input name="location" label="Lieu" defaultValue={editingEntry?.kind === "observation" ? editingEntry.record.location : effectiveShift ? `${effectiveShift.site} / ${effectiveShift.zone}` : ""} required />
            <Input name="observedAt" label="Date et heure" type="datetime-local" defaultValue={observationDate(editingEntry)} required />
            <RiskSelect defaultValue={editingEntry?.kind === "observation" ? editingEntry.record.riskLevel : "LOW"} />
            <label className="check"><input name="followUpNeeded" type="checkbox" defaultChecked={editingEntry?.kind === "observation" ? editingEntry.record.followUpNeeded : false} /> Suivi requis</label>
            <Textarea name="note" label="Note" defaultValue={editingEntry?.kind === "observation" ? editingEntry.record.note : ""} />
          </>
        )}
        <button className="primary" type="submit">{editingEntry ? "Mettre à jour" : "Enregistrer"}</button>
        {onCancelEdit && <button type="button" onClick={onCancelEdit}>Annuler</button>}
        {message && <p className="success">{message}</p>}
        {error && <p className="error">{error}</p>}
      </form>
    </section>
  );
}

function buildPayload(tab: QuickEntryTab, data: Record<string, FormDataEntryValue>, editing: boolean) {
  const riskLevel = (data.riskLevel || "LOW") as RiskLevel;
  if (tab === "incident") return { type: data.type, location: data.location, occurredAt: data.occurredAt, riskLevel, description: data.description, ...(editing ? { status: data.status } : {}) };
  if (tab === "patrol") {
    const base = {
      site: data.site,
      zone: data.zone,
      startedAt: data.startedAt,
      endedAt: data.endedAt || null,
      checkpoints: String(data.checkpoints || "").split(",").map((item) => item.trim()).filter(Boolean),
      anomalies: data.anomalies || null,
      riskLevel
    };
    return editing ? base : { ...base, status: data.anomalies ? "ANOMALY" : "COMPLETED" };
  }
  if (tab === "access") {
    return { personName: data.personName, company: data.company || null, reason: data.reason, zone: data.zone, enteredAt: data.enteredAt, exitedAt: data.exitedAt || null, validated: data.validated === "on", riskLevel };
  }
  return { category: data.category, location: data.location, observedAt: data.observedAt, riskLevel, followUpNeeded: data.followUpNeeded === "on", note: data.note };
}

function entryRoute(kind: ShiftEntryRecord["kind"]) {
  return {
    incident: "incidents",
    patrol: "patrols",
    access: "access-logs",
    observation: "observations"
  }[kind];
}

function incidentDefaults(shift: Shift | null | undefined, editingEntry: ShiftEntryRecord | null | undefined) {
  if (editingEntry?.kind === "incident") return editingEntry.record.location;
  return shift ? `${shift.site} / ${shift.zone}` : "";
}

function incidentDate(editingEntry: ShiftEntryRecord | null | undefined) {
  if (editingEntry?.kind === "incident") return localDateTime(editingEntry.record.occurredAt);
  return nowLocal();
}

function patrolDate(editingEntry: ShiftEntryRecord | null | undefined) {
  if (editingEntry?.kind === "patrol") return localDateTime(editingEntry.record.startedAt);
  return nowLocal();
}

function accessDate(editingEntry: ShiftEntryRecord | null | undefined) {
  if (editingEntry?.kind === "access") return localDateTime(editingEntry.record.enteredAt);
  return nowLocal();
}

function observationDate(editingEntry: ShiftEntryRecord | null | undefined) {
  if (editingEntry?.kind === "observation") return localDateTime(editingEntry.record.observedAt);
  return nowLocal();
}

function localDateTime(value: string) {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 16);
}

function Input(props: { name: string; label: string; type?: string; required?: boolean; defaultValue?: string }) {
  return <label>{props.label}<input {...props} /></label>;
}

function Textarea({ name, label, defaultValue }: { name: string; label: string; defaultValue?: string }) {
  return <label className="full">{label}<textarea name={name} required defaultValue={defaultValue} /></label>;
}

function RiskSelect({ defaultValue = "LOW" }: { defaultValue?: RiskLevel }) {
  return (
    <label>
      Risque
      <select name="riskLevel" defaultValue={defaultValue}>
        <option value="LOW">Faible</option>
        <option value="MEDIUM">Moyen</option>
        <option value="HIGH">Élevé</option>
        <option value="CRITICAL">Critique</option>
      </select>
    </label>
  );
}

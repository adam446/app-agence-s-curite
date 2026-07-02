import { FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, MessageSquareWarning, Plus, RotateCcw, UserCheck, UserX, X } from "lucide-react";
import { api, type User } from "../lib/api";
import { formatDate } from "../lib/date";
import { nowLocal } from "../lib/date";
import { riskLabels } from "../lib/constants";
import type { Complaint, RiskLevel } from "../lib/types";

type Filters = { search: string; riskLevel: string; status: string; assignedToId: string; from: string; to: string };
const emptyFilters: Filters = { search: "", riskLevel: "", status: "", assignedToId: "", from: "", to: "" };

export function Complaints({ currentUser }: { currentUser: User }) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selectedId, setSelectedId] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [suspending, setSuspending] = useState(false);
  const [suspensionReason, setSuspensionReason] = useState("");
  const [suspensionUntil, setSuspensionUntil] = useState("");
  const selected = useMemo(() => complaints.find((item) => item.id === selectedId) || complaints[0], [complaints, selectedId]);
  const canManage = currentUser.role === "ADMIN" || (currentUser.role === "SUPERVISOR" && selected?.scope !== "ADMIN_ONLY");
  const managers = users.filter((user) => user.isActive && user.id !== selected?.targetUser?.id && (selected?.scope === "ADMIN_ONLY" ? user.role === "ADMIN" : user.role === "SUPERVISOR" || user.role === "ADMIN"));

  async function load(values = filters) {
    try {
      const params = new URLSearchParams();
      Object.entries(values).forEach(([key, value]) => { if (value) params.set(key, value); });
      const data = await api<Complaint[]>(`/complaints?${params}`);
      setComplaints(data);
      if (!data.some((item) => item.id === selectedId)) setSelectedId(data[0]?.id || "");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chargement impossible");
    }
  }

  useEffect(() => {
    Promise.all([api<User[]>(canManage ? "/users" : "/users/directory"), api<Complaint[]>("/complaints")]).then(([userData, complaintData]) => {
      setUsers(userData);
      setComplaints(complaintData);
      setSelectedId(complaintData[0]?.id || "");
    }).catch((err) => setError(err instanceof Error ? err.message : "Chargement impossible"));
  }, []);

  useEffect(() => {
    setNote("");
    setSuspending(false);
    setSuspensionReason("");
    setSuspensionUntil("");
  }, [selectedId]);

  async function update(path: string, options: RequestInit, success: string) {
    try {
      await api(path, options);
      setMessage(success);
      setError("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible");
    }
  }

  async function submitFilters(event: FormEvent) {
    event.preventDefault();
    await load();
  }

  async function submitNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const trimmed = note.trim();
    if (!trimmed) {
      setError("Saisis une note avant de l’ajouter.");
      return;
    }
    await update(`/complaints/${selected.id}/actions`, { method: "POST", body: JSON.stringify({ note: trimmed }) }, "Note ajoutée.");
    setNote("");
  }

  async function submitComplaint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    try {
      await api("/complaints", { method: "POST", body: JSON.stringify({
        subject: data.subject,
        complainant: data.complainant,
        complainantContact: data.complainantContact,
        category: data.category,
        relationshipToTarget: data.relationshipToTarget || null,
        incidentContext: data.incidentContext || null,
        immediateRisk: data.immediateRisk === "on",
        occurredAt: data.occurredAt,
        location: data.location,
        witnesses: data.witnesses || null,
        desiredOutcome: data.desiredOutcome,
        attachmentReference: data.attachmentReference || null,
        targetUserId: data.targetUserId,
        details: data.details,
        riskLevel: data.riskLevel
      }) });
      form.reset();
      setCreating(false);
      setMessage("Plainte enregistrée.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible");
    }
  }

  async function resolveComplaint() {
    if (!selected) return;
    const resolvedNote = note.trim() || "Plainte résolue.";
    await update(`/complaints/${selected.id}/resolve`, { method: "POST", body: JSON.stringify({ note: resolvedNote }) }, "Plainte résolue.");
    setNote("");
  }

  async function reopenComplaint() {
    if (!selected) return;
    const reopenedNote = note.trim() || "Plainte réouverte.";
    await update(`/complaints/${selected.id}/reopen`, { method: "POST", body: JSON.stringify({ note: reopenedNote }) }, "Plainte réouverte.");
    setNote("");
  }

  async function submitSuspension(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const reason = suspensionReason.trim();
    if (!reason) {
      setError("Ajoute une raison avant de suspendre le compte.");
      return;
    }
    await update(
      `/complaints/${selected.id}/suspend-account`,
      {
        method: "POST",
        body: JSON.stringify({
          reason,
          ...(suspensionUntil ? { until: toIsoFromLocalInput(suspensionUntil) } : {})
        })
      },
      "Compte suspendu."
    );
    window.dispatchEvent(new Event("accounts:changed"));
    setSuspending(false);
    setSuspensionReason("");
    setSuspensionUntil("");
  }

  const stats = {
    open: complaints.filter((item) => item.status === "OPEN").length,
    reviewing: complaints.filter((item) => item.status === "REVIEWING").length,
    critical: complaints.filter((item) => item.riskLevel === "CRITICAL" && item.status !== "RESOLVED").length,
    resolved: complaints.filter((item) => item.status === "RESOLVED").length
  };

  return (
    <section className="registry-page">
      <header className="registry-header"><div><h2>Traitement des plaintes</h2><p className="hint">Dossiers indépendants des quarts, triage et historique d’action.</p></div><button className="primary inline" onClick={() => setCreating(true)}><Plus size={16} /> Nouvelle plainte</button></header>
      <div className="complaint-stats"><Stat icon={<AlertTriangle />} label="Ouvertes" value={stats.open} /><Stat icon={<Clock3 />} label="En traitement" value={stats.reviewing} /><Stat icon={<MessageSquareWarning />} label="Critiques" value={stats.critical} /><Stat icon={<CheckCircle2 />} label="Résolues" value={stats.resolved} /></div>
      <form className="registry-filters panel" onSubmit={submitFilters}>
        <input value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Sujet, plaignant ou détails" />
        <select value={filters.riskLevel} onChange={(event) => setFilters({ ...filters, riskLevel: event.target.value })}><option value="">Toutes priorités</option><option value="CRITICAL">Critique</option><option value="HIGH">Élevée</option><option value="MEDIUM">Moyenne</option><option value="LOW">Faible</option></select>
        <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">Tous statuts</option><option value="OPEN">Ouverte</option><option value="REVIEWING">En traitement</option><option value="RESOLVED">Résolue</option></select>
        <select value={filters.assignedToId} onChange={(event) => setFilters({ ...filters, assignedToId: event.target.value })}><option value="">Tous responsables</option>{managers.map((manager) => <option key={manager.id} value={manager.id}>{manager.name}</option>)}</select>
        <input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
        <input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
        <button className="primary">Filtrer</button><button type="button" onClick={() => { setFilters(emptyFilters); load(emptyFilters); }}>Réinitialiser</button>
      </form>
      {message && <p className="success">{message}</p>}{error && <p className="error">{error}</p>}
      <div className="registry-workspace complaints-workspace">
        <div className="registry-list panel">
          <div className="registry-list-title"><strong>{complaints.length} plainte{complaints.length > 1 ? "s" : ""}</strong><span>Priorité puis ancienneté</span></div>
          {complaints.map((item) => <button key={item.id} className={selected?.id === item.id ? "registry-row complaint-row active" : "registry-row complaint-row"} onClick={() => setSelectedId(item.id)}><span className={`risk ${item.riskLevel.toLowerCase()}`}>{riskLabels[item.riskLevel]}</span><span><strong>{item.subject}</strong><small>{item.complainant} · {ageLabel(item.createdAt)}</small><small>{item.targetUser?.name || "Personne retirée"} · {item.category}</small></span></button>)}
          {!complaints.length && <div className="empty-block"><MessageSquareWarning size={19} /> Aucune plainte trouvée.</div>}
        </div>
        {selected ? <article className="registry-detail complaint-detail panel">
          <div className="detail-title-row"><div><span className={`risk ${selected.riskLevel.toLowerCase()}`}>{riskLabels[selected.riskLevel]}</span><h2>{selected.subject}</h2><p>{selected.complainant}</p></div><span>{formatDate(selected.createdAt)}<small>{ageLabel(selected.createdAt)}</small></span></div>
          <div className="record-meta"><span><small>Statut</small>{statusLabel(selected.status)}</span><span><small>Personne visée</small>{selected.targetUser?.name || "Compte retiré"} · {selected.targetUser?.role || "-"} · {selected.targetUser?.isActive === false ? "Suspendu" : "Actif"}</span><span><small>Responsable</small>{selected.assignedTo?.name || "Non assignée"}</span><span><small>Créée par</small>{selected.agent?.name || "-"}</span></div>
          {selected.targetUser?.isActive === false && (
            <section className="complaint-description">
              <h3>Suspension du compte</h3>
              <p><strong>Depuis :</strong> {selected.targetUser.suspendedAt ? formatDate(selected.targetUser.suspendedAt) : "-"}</p>
              <p><strong>Jusqu’à :</strong> {selected.targetUser.suspendedUntil ? formatDate(selected.targetUser.suspendedUntil) : "Jusqu’à nouvel ordre"}</p>
              <p><strong>Raison :</strong> {selected.targetUser.suspensionReason || "Non précisée"}</p>
            </section>
          )}
          {canManage && <div className="complaint-controls">
            <label>Priorité<select value={selected.riskLevel} onChange={(event) => update(`/complaints/${selected.id}`, { method: "PATCH", body: JSON.stringify({ riskLevel: event.target.value }) }, "Priorité mise à jour.")}>{(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as RiskLevel[]).map((risk) => <option key={risk} value={risk}>{riskLabels[risk]}</option>)}</select></label>
            <label>Responsable<select value={selected.assignedTo?.id || ""} onChange={(event) => update(`/complaints/${selected.id}`, { method: "PATCH", body: JSON.stringify({ assignedToId: event.target.value || null }) }, "Responsable mis à jour.")}><option value="">Non assignée</option>{managers.map((manager) => <option key={manager.id} value={manager.id}>{manager.name}</option>)}</select></label>
            {selected.status !== "RESOLVED" && <button onClick={() => update(`/complaints/${selected.id}/take`, { method: "POST" }, "Plainte prise en charge.")}><UserCheck size={17} /> Prendre en charge</button>}
            {currentUser.role === "ADMIN" && selected.targetUser?.isActive !== false && <button type="button" onClick={() => setSuspending(true)}><UserX size={17} /> Suspendre le compte</button>}
          </div>}
          <section className="complaint-description">
            <h3>Dossier et triage</h3>
            <p><strong>{selected.category}</strong> · {formatDate(selected.occurredAt)} · {selected.location}</p>
            <p>{selected.details}</p>
            <p><strong>Contact :</strong> {selected.complainantContact}</p>
            <p><strong>Lien avec la personne visée :</strong> {selected.relationshipToTarget || "Non précisé"}</p>
            <p><strong>Contexte immédiat :</strong> {selected.incidentContext || "Non précisé"}</p>
            <p><strong>Risque immédiat :</strong> {selected.immediateRisk ? "Oui" : "Non"}</p>
            <p><strong>Témoins :</strong> {selected.witnesses || "Aucun indiqué"}</p>
            <p><strong>Résultat souhaité :</strong> {selected.desiredOutcome}</p>
            {selected.attachmentReference && <p><strong>Pièce jointe :</strong> {selected.attachmentReference}</p>}
            <p className="hint">{selected.scope === "ADMIN_ONLY" ? "Traitement confidentiel par les administrateurs" : "Traitement standard"}</p>
          </section>
          {canManage && <form className="complaint-note-form" onSubmit={submitNote}><textarea name="note" placeholder="Note d’action ou résolution" value={note} onChange={(event) => setNote(event.target.value)} /><div><button className="primary" type="submit">Ajouter une note</button>{selected.status === "RESOLVED" ? <button type="button" onClick={reopenComplaint}><RotateCcw size={17} /> Réouvrir</button> : <button type="button" onClick={resolveComplaint}><CheckCircle2 size={17} /> Résoudre</button>}</div></form>}
          <section className="action-history"><h3>Historique</h3>{selected.actions.map((action) => <div className="history-row" key={action.id}><span className="history-marker" /><div><strong>{actionLabel(action.type)}</strong><span>{action.actor.name} · {formatDate(action.createdAt)}</span>{action.note && <p>{action.note}</p>}</div></div>)}</section>
        </article> : <div className="panel empty-block"><MessageSquareWarning size={19} /> Sélectionnez une plainte.</div>}
      </div>
      {creating && <div className="modal-backdrop"><form className="modal-panel mini-form complaint-create-modal" onSubmit={submitComplaint}><div className="modal-head"><h2>Nouvelle plainte</h2><button type="button" onClick={() => setCreating(false)}><X size={18} /></button></div><select name="targetUserId" defaultValue="" required><option value="" disabled>Personne visée</option>{users.filter((user) => user.isActive && user.id !== currentUser.id).map((user) => <option key={user.id} value={user.id}>{user.name} · {user.role}</option>)}</select><input name="subject" placeholder="Sujet" required /><input name="category" placeholder="Catégorie" required /><input name="relationshipToTarget" placeholder="Lien avec la personne visée" /><textarea name="incidentContext" placeholder="Contexte immédiat" /><label className="checkbox-field"><input name="immediateRisk" type="checkbox" /> Risque immédiat ou sécuritaire</label><input name="complainant" placeholder="Nom du plaignant" defaultValue={currentUser.name} required /><input name="complainantContact" placeholder="Courriel ou téléphone" defaultValue={currentUser.email} required /><input name="occurredAt" type="datetime-local" defaultValue={nowLocal()} required /><input name="location" placeholder="Lieu" required /><input name="witnesses" placeholder="Témoins (optionnel)" /><input name="attachmentReference" placeholder="Référence de pièce jointe (optionnel)" /><select name="riskLevel" defaultValue="MEDIUM"><option value="LOW">Faible</option><option value="MEDIUM">Moyen</option><option value="HIGH">Élevé</option><option value="CRITICAL">Critique</option></select><textarea name="details" placeholder="Description détaillée" required /><textarea name="desiredOutcome" placeholder="Résultat souhaité" required /><button className="primary">Enregistrer la plainte</button></form></div>}
      {suspending && selected && <div className="modal-backdrop"><form className="modal-panel mini-form complaint-create-modal" onSubmit={submitSuspension}><div className="modal-head"><h2>Suspendre le compte</h2><button type="button" onClick={() => setSuspending(false)}><X size={18} /></button></div><p className="hint">Compte de la personne accusée: {selected.targetUser?.name || "Personne visée"}</p><textarea name="reason" placeholder="Raison de la suspension" value={suspensionReason} onChange={(event) => setSuspensionReason(event.target.value)} required /><input name="until" type="datetime-local" value={suspensionUntil} onChange={(event) => setSuspensionUntil(event.target.value)} /><p className="hint">Laisser vide signifie: jusqu’à nouvel ordre.</p><button className="primary">Suspendre le compte</button></form></div>}
    </section>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number }) { return <div className="stat">{icon}<span>{label}</span><strong>{value}</strong></div>; }
function statusLabel(status: Complaint["status"]) { return { OPEN: "Ouverte", REVIEWING: "En traitement", RESOLVED: "Résolue" }[status]; }
function actionLabel(type: Complaint["actions"][number]["type"]) { return { CREATED: "Création", ASSIGNED: "Assignation", TAKEN: "Prise en charge", NOTE: "Note", RESOLVED: "Résolution", REOPENED: "Réouverture", SUSPENDED: "Suspension du compte" }[type]; }
function ageLabel(date: string) { const hours = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 3600000)); return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} j ${hours % 24} h`; }
function toIsoFromLocalInput(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

import { FormEvent, type ReactNode, useState } from "react";
import { AlertCircle, CheckCircle2, ClipboardList, ClipboardPen, Coffee, Eye, FileText, LogIn, LogOut, Play, Plus, Square, TimerReset, UserRoundCheck, XCircle } from "lucide-react";
import { formatDate } from "../../lib/date";
import { clockStatusLabels, shiftStatusLabels, shiftTypeLabel } from "../../lib/constants";
import type { User } from "../../lib/api";
import type { Shift, ShiftApplication, ShiftEntryRecord, ShiftReport, ShiftTask, TaskAction } from "../../lib/types";
import { ShiftTaskCard } from "./ShiftTaskCard";
import { ShiftPlanPanel } from "./ShiftPlanPanel";
import { QuickEntry, type QuickEntryTab } from "../../pages/QuickEntry";

type Tab = "overview" | "entry" | "tasks" | "reports" | "punches" | "plan";

export function ShiftDetail({
  shift, user, isSupervisor, isAdmin, onClock, onTaskAction, onEditTask, onDeleteTask, onAssignTask, onAssignShift, onReport, onEntrySaved, onApply, onApplicationDecision, onJoin, onDepartMember
}: {
  shift: Shift;
  user: User;
  isSupervisor: boolean;
  isAdmin: boolean;
  onClock: (action: "clock-in" | "break-start" | "break-end" | "clock-out" | "complete") => Promise<void>;
  onTaskAction: (taskId: string, action: TaskAction) => void;
  onEditTask: (task: ShiftTask) => void;
  onDeleteTask: (task: ShiftTask) => void;
  onAssignTask: () => void;
  onAssignShift: () => void;
  onReport: (event: FormEvent<HTMLFormElement>, reportId?: string) => Promise<boolean>;
  onEntrySaved: () => Promise<void>;
  onApply: () => Promise<void>;
  onApplicationDecision: (applicationId: string, action: "approve" | "reject") => Promise<void>;
  onJoin: () => Promise<void>;
  onDepartMember: (membershipId: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<Tab>(() => shift.status === "ACTIVE" && shift.clockStatus === "CLOCKED_IN" && shift.agent?.id === user.id ? "entry" : "overview");
  const [editingReport, setEditingReport] = useState<ShiftReport | null>(null);
  const [reportComposerOpen, setReportComposerOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ShiftEntryRecord | null>(null);
  const [entryComposerOpen, setEntryComposerOpen] = useState(false);
  const [entryComposerTab, setEntryComposerTab] = useState<QuickEntryTab>("incident");
  const [entrySearch, setEntrySearch] = useState("");
  const [entryKind, setEntryKind] = useState<"all" | QuickEntryTab>("all");
  const canOperate = Boolean(shift.currentMembership);
  const canWriteReport = canOperate && shift.status === "ACTIVE" && shift.clockStatus === "CLOCKED_IN";
  const canCreateReport = canWriteReport || (isSupervisor && shift.status !== "COMPLETED" && shift.status !== "CANCELLED");
  const canManage = isAdmin || shift.currentMembership?.role === "SUPERVISOR";
  const canOpenEntryComposer = canOperate || isSupervisor;
  const hasActivePunches = shift.members.some((member) => member.status === "ACTIVE" && (member.clockStatus === "CLOCKED_IN" || member.clockStatus === "ON_BREAK"));
  const application = shift.applications.find((item) => item.user.id === user.id);
  const entryCount = shift.incidents.length + shift.patrols.length + shift.accessLogs.length + shift.observations.length;
  const canApply = user.role === "AGENT" && shift.remainingAgents > 0 && !shift.currentMembership && !application;
  const entryEditorVisible = entryComposerOpen || Boolean(editingEntry);
  const filteredIncidents = shift.incidents.filter((item) => matchesEntry(item, entrySearch));
  const filteredPatrols = shift.patrols.filter((item) => matchesEntry(item, entrySearch));
  const filteredAccessLogs = shift.accessLogs.filter((item) => matchesEntry(item, entrySearch));
  const filteredObservations = shift.observations.filter((item) => matchesEntry(item, entrySearch));
  const manualTasks = shift.tasks.filter((task) => task.kind !== "RONDE");
  const roundTasks = shift.tasks.filter((task) => task.kind === "RONDE");
  const now = Date.now();
  const punchInEarlyLimit = new Date(shift.scheduledStart).getTime() - 15 * 60 * 1000;
  const punchOutLateLimit = new Date(shift.scheduledEnd).getTime() + 60 * 60 * 1000;
  const canClockInNow = now >= punchInEarlyLimit;
  const canClockOutNow = now <= punchOutLateLimit;

  return (
    <section className="shift-detail">
      <header className="shift-header">
        <div>
          <div className="shift-heading-line"><h2>{shift.title}</h2><span className={`clock-badge ${shift.clockStatus.toLowerCase()}`}>{clockStatusLabels[shift.clockStatus]}</span></div>
          <p>{shiftTypeLabel(shift.shiftType)} · {shift.members.filter((member) => member.status === "ACTIVE").length} membre(s) · {shift.site} / {shift.zone}</p>
        </div>
        <div className="status-actions">
          {canOperate && shift.clockInEnabled && shift.clockStatus === "NOT_STARTED" && shift.status !== "COMPLETED" && <button onClick={() => onClock("clock-in")} disabled={!canClockInNow} title={!canClockInNow ? "Pointage autorisé seulement dans les 15 minutes avant le quart" : "Entrer"}><LogIn size={16} /> Entrer</button>}
          {canOperate && shift.clockStatus === "CLOCKED_IN" && <button onClick={() => onClock("break-start")}><Coffee size={16} /> Pause</button>}
          {canOperate && shift.clockStatus === "ON_BREAK" && <button onClick={() => onClock("break-end")}><Play size={16} /> Reprendre</button>}
          {canOperate && shift.clockStatus === "CLOCKED_IN" && <button onClick={() => onClock("clock-out")} disabled={!canClockOutNow} title={!canClockOutNow ? "Sortie autorisée jusqu'à 1 heure après la fin prévue" : "Sortir"}><LogOut size={16} /> Sortir</button>}
          {canManage && shift.status === "ACTIVE" && <button onClick={() => onClock("complete")} disabled={hasActivePunches} title={hasActivePunches ? "Tous les membres doivent avoir terminé leur pointage" : "Fermer le quart"}><Square size={15} /> Fermer le quart</button>}
          {canApply && <button onClick={onApply}><Plus size={16} /> Postuler</button>}
          {user.role === "SUPERVISOR" && !shift.currentMembership && shift.remainingSupervisors > 0 && <button onClick={onJoin}><Plus size={16} /> Rejoindre</button>}
          {canManage && <button onClick={onAssignTask}><Plus size={16} /> Tâche</button>}
          {canManage && <button onClick={onAssignShift}><Plus size={16} /> Ajouter un membre</button>}
        </div>
      </header>

      <div className="detail-metrics">
        <span><small>Heures payées</small>{shift.hoursWorked.toFixed(2)} h</span>
        <span><small>Taux</small>{shift.hourlyRate.toFixed(2)} $/h</span>
        <span><small>Paie estimée</small>{shift.estimatedPay.toFixed(2)} $</span>
        <span><small>Quart</small>{shiftStatusLabels[shift.status]}</span>
      </div>

      <nav className="detail-tabs">
        <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>Aperçu</button>
        <button className={tab === "entry" ? "active" : ""} onClick={() => setTab("entry")}>Saisie <span>{entryCount}</span></button>
        <button className={tab === "tasks" ? "active" : ""} onClick={() => setTab("tasks")}>Tâches <span>{shift.tasks.length}</span></button>
        <button className={tab === "reports" ? "active" : ""} onClick={() => setTab("reports")}>Rapports <span>{shift.reports.length}</span></button>
        <button className={tab === "plan" ? "active" : ""} onClick={() => setTab("plan")}>Plan <span>{shift.plan ? 1 : 0}</span></button>
        <button className={tab === "punches" ? "active" : ""} onClick={() => setTab("punches")}>Pointages <span>{shift.punches.length}</span></button>
      </nav>

      <div className="tab-content">
        {tab === "overview" && <div className="overview-grid">
          <section><h3>Horaire</h3><p>Prévu: {formatDate(shift.scheduledStart)} - {formatDate(shift.scheduledEnd)}</p><p>Première entrée: {shift.actualStart ? formatDate(shift.actualStart) : "-"}</p><p>Dernière sortie: {shift.actualEnd ? formatDate(shift.actualEnd) : "-"}</p></section>
          <section><h3>Paramètres</h3><p>Pause prévue: {shift.breakMinutes} minutes</p><p>Pointage: {shift.clockInEnabled ? "Autorisé" : "Désactivé"}</p><p>Notes: {shift.notes || "Aucune note"}</p></section>
          <section>
            <h3>Équipe ({shift.members.filter((member) => member.status === "ACTIVE").length}/{shift.maxAgents + shift.maxSupervisors})</h3>
            <div className="application-list">
              {shift.members.filter((member) => member.status === "ACTIVE").map((member) => <article className="entry-row" key={member.id}><UserRoundCheck size={18} /><div><strong>{member.user.name}</strong><span>{member.role === "SUPERVISOR" ? "Superviseur" : "Agent"} · {clockStatusLabels[member.clockStatus]} · {member.hoursWorked.toFixed(2)} h</span></div>{canManage && member.userId !== user.id && <button type="button" onClick={() => onDepartMember(member.id)}>{member.actualStart ? "Déclarer le départ" : "Retirer"}</button>}</article>)}
            </div>
          </section>
          <section>
            <h3>Candidatures</h3>
            {shift.applications.length ? (
              <div className="application-list">
                {shift.applications.map((application) => <ApplicationRow key={application.id} application={application} canModerate={canManage} onDecision={onApplicationDecision} />)}
              </div>
            ) : <p>Aucune candidature.</p>}
            {application && <p className="hint">Votre candidature est {application.status.toLowerCase()}.</p>}
          </section>
        </div>}

        {tab === "entry" && (
          <div className="entry-tab-layout">
            <section className="entry-history panel">
              <div className="entry-history-head">
                <h3>Saisies du quart</h3>
                {canOpenEntryComposer && <button type="button" className="icon-button" title="Nouvelle saisie" onClick={() => { setEntryComposerOpen(true); setEntryComposerTab("incident"); setEditingEntry(null); }}>
                  <Plus size={16} />
                </button>}
              </div>
              <div className="entry-history-filters">
                <input value={entrySearch} onChange={(event) => setEntrySearch(event.target.value)} placeholder="Rechercher dans les saisies" />
                <select value={entryKind} onChange={(event) => setEntryKind(event.target.value as "all" | QuickEntryTab)}><option value="all">Tous les types</option><option value="incident">Incidents</option><option value="patrol">Rondes</option><option value="access">Accès</option><option value="observation">Observations</option></select>
              </div>
              {(entryKind === "all" || entryKind === "incident") && <EntryGroup title="Incidents" icon={<AlertCircle size={17} />} emptyIcon={<AlertCircle size={17} />} canEdit={(incident) => incident.agent.id === user.id} items={filteredIncidents} renderRow={(incident) => (
                <>
                  <strong>{incident.type}</strong>
                  <span>{incident.location} · {incident.riskLevel} · {formatDate(incident.occurredAt)}</span>
                  <p>{incident.description}</p>
                </>
              )} onEdit={(incident) => setEditingEntry({ kind: "incident", record: incident })} />}
              {(entryKind === "all" || entryKind === "patrol") && <EntryGroup title="Rondes" icon={<ClipboardList size={17} />} emptyIcon={<ClipboardList size={17} />} canEdit={(patrol) => patrol.agent.id === user.id} items={filteredPatrols} renderRow={(patrol) => (
                <>
                  <strong>{patrol.site} / {patrol.zone}</strong>
                  <span>{patrol.status} · {patrol.riskLevel} · {formatDate(patrol.startedAt)}</span>
                  <p>{patrol.anomalies || "Aucune anomalie signalée"}</p>
                </>
              )} onEdit={(patrol) => setEditingEntry({ kind: "patrol", record: patrol })} />}
              {(entryKind === "all" || entryKind === "access") && <EntryGroup title="Accès" icon={<UserRoundCheck size={17} />} emptyIcon={<UserRoundCheck size={17} />} canEdit={(access) => access.agent.id === user.id} items={filteredAccessLogs} renderRow={(access) => (
                <>
                  <strong>{access.personName}</strong>
                  <span>{access.zone} · {access.riskLevel} · {formatDate(access.enteredAt)}</span>
                  <p>{access.reason}</p>
                </>
              )} onEdit={(access) => setEditingEntry({ kind: "access", record: access })} />}
              {(entryKind === "all" || entryKind === "observation") && <EntryGroup title="Observations" icon={<Eye size={17} />} emptyIcon={<Eye size={17} />} canEdit={(observation) => observation.agent.id === user.id} items={filteredObservations} renderRow={(observation) => (
                <>
                  <strong>{observation.category}</strong>
                  <span>{observation.location} · {observation.riskLevel} · {formatDate(observation.observedAt)}</span>
                  <p>{observation.note}</p>
                </>
              )} onEdit={(observation) => setEditingEntry({ kind: "observation", record: observation })} />}
              {!canOpenEntryComposer && <div className="locked-note"><ClipboardPen size={19} /><span>La saisie est disponible pour les membres affectés au quart et les gestionnaires.</span></div>}
            </section>
            {entryEditorVisible && (canOpenEntryComposer || isSupervisor) && <div className="modal-backdrop"><div className="modal-panel entry-modal"><div className="modal-head"><h2>{editingEntry ? "Modifier la saisie" : "Nouvelle saisie"}</h2><button type="button" onClick={() => { setEditingEntry(null); setEntryComposerOpen(false); }}><XCircle size={18} /></button></div><QuickEntry shift={shift} embedded initialTab={entryComposerTab} editingEntry={editingEntry} onCancelEdit={() => { setEditingEntry(null); setEntryComposerOpen(false); }} onSaved={async () => { await onEntrySaved(); setEditingEntry(null); setEntryComposerOpen(false); }} /></div></div>}
          </div>
        )}

        {tab === "tasks" && <div className="task-list">
          <section className="panel task-group-panel">
            <div className="entry-history-head">
              <h3>Tâches</h3>
              <span className="hint">{manualTasks.length}</span>
            </div>
            {manualTasks.length ? manualTasks.map((task) => <ShiftTaskCard key={task.id} shift={shift} task={task} canManage={canManage} onAction={onTaskAction} onEdit={onEditTask} onDelete={onDeleteTask} />) : <Empty icon={<ClipboardList />} text="Aucune tâche assignée." />}
          </section>
          <section className="panel task-group-panel">
            <div className="entry-history-head">
              <h3>Rondes</h3>
              <span className="hint">{roundTasks.length}</span>
            </div>
            {roundTasks.length ? roundTasks.map((task) => <ShiftTaskCard key={task.id} shift={shift} task={task} canManage={canManage} onAction={onTaskAction} onEdit={onEditTask} onDelete={onDeleteTask} />) : <Empty icon={<ClipboardList />} text="Aucune ronde assignée." />}
          </section>
        </div>}

        {tab === "reports" && <div className="report-tab-layout">
          <section className="entry-history panel"><div className="entry-history-head"><h3>Rapports du quart</h3>{canCreateReport && <button type="button" className="icon-button" title="Nouveau rapport" onClick={() => { setEditingReport(null); setReportComposerOpen(true); }}><Plus size={16} /></button>}</div><div className="entry-list">{shift.reports.map((report) => <article className="entry-row" key={report.id}>
            <FileText size={18} /><div><strong>{report.title}</strong><span>{report.author?.name || shift.agent?.name || "Non assigné"} · {formatDate(report.createdAt)}</span><p>{report.content}</p></div>
            {canCreateReport && report.author?.id === user.id && <button className="icon-button" title="Modifier" onClick={() => { setEditingReport(report); setReportComposerOpen(false); }}>Modifier</button>}
          </article>)}{!shift.reports.length && <Empty icon={<FileText />} text="Aucun rapport pour ce quart." />}</div>{!canCreateReport && <div className="locked-note"><TimerReset size={19} /><span>Un pointage actif est requis pour ajouter un rapport.</span></div>}</section>
          {(reportComposerOpen || editingReport) && canCreateReport && <div className="modal-backdrop"><form key={editingReport?.id || "new"} className="modal-panel mini-form entry-modal" onSubmit={async (event) => { if (await onReport(event, editingReport?.id)) { setEditingReport(null); setReportComposerOpen(false); } }}>
            <div className="modal-head"><h2>{editingReport ? "Modifier le rapport" : "Nouveau rapport"}</h2><button type="button" onClick={() => { setEditingReport(null); setReportComposerOpen(false); }}><XCircle size={18} /></button></div>
            <select name="type" defaultValue={editingReport?.type || "END_SHIFT"}><option value="DAILY">Journalier</option><option value="END_SHIFT">Fin de quart</option><option value="SPECIAL">Spécial</option></select>
            <input name="title" placeholder="Titre" defaultValue={editingReport?.title || `Rapport de quart - ${shift.title}`} required />
            <textarea name="content" placeholder="Compte rendu" defaultValue={editingReport?.content || buildEntrySummary(shift)} required />
            <button className="primary">{editingReport ? "Enregistrer" : "Ajouter le rapport"}</button>
          </form></div>}
        </div>}

        {tab === "plan" && <ShiftPlanPanel shift={shift} isSupervisor={isSupervisor} isAdmin={isAdmin} onRefresh={onEntrySaved} />}

        {tab === "punches" && <div className="punch-list">{shift.punches.map((punch) => <div className="punch-row" key={punch.id}><span className={punchClass(punch.type)}>{punchLabel(punch.type)}</span><strong>{formatDate(punch.punchedAt)}</strong><span>{punch.user.name}</span></div>)}{!shift.punches.length && <Empty icon={<TimerReset />} text="Aucun pointage enregistré." />}</div>}
      </div>
    </section>
  );
}

function punchLabel(type: Shift["punches"][number]["type"]) {
  return { CLOCK_IN: "Entrée", BREAK_START: "Pause", BREAK_END: "Reprise", CLOCK_OUT: "Sortie" }[type];
}

function punchClass(type: Shift["punches"][number]["type"]) {
  return type === "CLOCK_IN" || type === "BREAK_END" ? "punch-in" : type === "BREAK_START" ? "punch-break" : "punch-out";
}

function matchesEntry(item: object, search: string) {
  return !search.trim() || JSON.stringify(item).toLowerCase().includes(search.trim().toLowerCase());
}

function buildEntrySummary(shift: Shift) {
  const lines = [
    `Quart: ${shift.title} - ${shift.site} / ${shift.zone}`,
    `Incidents: ${shift.incidents.length}`,
    `Rondes: ${shift.patrols.length}`,
    `Accès: ${shift.accessLogs.length}`,
    `Observations: ${shift.observations.length}`
  ];
  const notable = [
    ...shift.incidents.map((item) => `Incident - ${item.type}: ${item.description}`),
    ...shift.patrols.filter((item) => item.anomalies).map((item) => `Ronde - ${item.site}/${item.zone}: ${item.anomalies}`),
    ...shift.observations.filter((item) => item.followUpNeeded).map((item) => `Suivi - ${item.category}: ${item.note}`)
  ];
  return [...lines, "", "Faits saillants:", ...(notable.length ? notable : ["Aucun fait saillant."]), "", "Conclusion:"].join("\n");
}

function Empty({ icon, text }: { icon: ReactNode; text: string }) {
  return <div className="empty-block">{icon}<span>{text}</span></div>;
}

function ApplicationRow({
  application,
  canModerate,
  onDecision
}: {
  application: ShiftApplication;
  canModerate: boolean;
  onDecision: (applicationId: string, action: "approve" | "reject") => Promise<void>;
}) {
  return (
    <article className="entry-row">
      <CheckCircle2 size={18} />
      <div>
        <strong>{application.user.name}</strong>
        <span>{application.status} · {formatDate(application.createdAt)}</span>
        {application.note && <p>{application.note}</p>}
      </div>
      {canModerate && application.status === "PENDING" && (
        <div className="application-actions">
          <button type="button" onClick={() => onDecision(application.id, "approve")}><CheckCircle2 size={16} /> Accepter</button>
          <button type="button" onClick={() => onDecision(application.id, "reject")}><XCircle size={16} /> Refuser</button>
        </div>
      )}
    </article>
  );
}

function EntryGroup<T>({
  title,
  icon,
  emptyIcon,
  items,
  canEdit,
  renderRow,
  onEdit
}: {
  title: string;
  icon: ReactNode;
  emptyIcon: ReactNode;
  items: T[];
  canEdit: (item: T) => boolean;
  renderRow: (item: T) => ReactNode;
  onEdit: (item: T) => void;
}) {
  return (
    <section className="entry-group">
      <div className="entry-group-head">
        <h4>{icon}{title}</h4>
        <span>{items.length}</span>
      </div>
      <div className="entry-list">
        {items.map((item: T) => (
          <article className="entry-row" key={(item as { id: string }).id}>
            <div>{renderRow(item)}</div>
          {canEdit(item) && <button type="button" className="icon-button" title="Modifier" onClick={() => onEdit(item)}><ClipboardPen size={16} /></button>}
          </article>
        ))}
        {!items.length && <Empty icon={emptyIcon} text="Aucune saisie." />}
      </div>
    </section>
  );
}

import { useMemo, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import type { User } from "../../lib/api";
import type { Shift, ShiftTask } from "../../lib/types";
import { nowLocal } from "../../lib/date";
import { shiftTypeOptions } from "../../lib/constants";

export function ShiftModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <div className="modal-backdrop">
      <form className="modal-panel mini-form" onSubmit={onSubmit}>
        <div className="modal-head"><h2>Nouveau quart</h2><button type="button" onClick={onClose}><X size={18} /></button></div>
        <select name="shiftType" defaultValue="SURVEILLANCE" required>
          {shiftTypeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <input name="title" placeholder="Titre" required />
        <input name="site" placeholder="Site" required />
        <input name="zone" placeholder="Zone" required />
        <input name="scheduledStart" type="datetime-local" defaultValue={nowLocal()} required />
        <input name="scheduledEnd" type="datetime-local" required />
        <input name="breakMinutes" type="number" min="0" defaultValue="30" placeholder="Pause minutes" />
        <label>Agents maximum<input name="maxAgents" type="number" min="1" defaultValue="1" required /></label>
        <label>Superviseurs maximum<input name="maxSupervisors" type="number" min="1" defaultValue="1" required /></label>
        <input name="hourlyRate" type="number" min="0" step="0.01" defaultValue="24.50" placeholder="Taux horaire" required />
        <label className="check"><input name="clockInEnabled" type="checkbox" defaultChecked /> Autoriser le pointage</label>
        <textarea name="notes" placeholder="Notes" />
        <button className="primary"><Plus size={16} /> Créer</button>
      </form>
    </div>
  );
}

export function ShiftAssignModal({ users, selected, onClose, onSubmit }: { users: User[]; selected: Shift; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <div className="modal-backdrop">
      <form className="modal-panel mini-form" onSubmit={onSubmit}>
        <div className="modal-head"><h2>Ajouter un membre</h2><button type="button" onClick={onClose}><X size={18} /></button></div>
        <p className="hint">{selected.title} · {selected.remainingAgents} place(s) agent · {selected.remainingSupervisors} place(s) superviseur</p>
        <select name="userId" defaultValue="" required>
          <option value="" disabled>Sélectionner une personne</option>
          {users.filter((user) => user.role === "AGENT" ? selected.remainingAgents > 0 : selected.remainingSupervisors > 0).map((user) => <option key={user.id} value={user.id}>{user.name} · {user.role === "AGENT" ? "Agent" : "Superviseur"}</option>)}
        </select>
        <button className="primary"><Plus size={16} /> Enregistrer</button>
      </form>
    </div>
  );
}

export function TaskModal({ users, selected, task, onClose, onSubmit }: { users: User[]; selected: Shift; task?: ShiftTask | null; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const hasUsers = users.length > 0;
  const activeSchedules = useMemo(() => (selected.plan?.roundSchedules || []).filter((schedule) => schedule.active), [selected.plan?.roundSchedules]);
  const pointMarkers = useMemo(
    () => (selected.plan?.markers || []).filter((marker) => marker.kind !== "PATROL"),
    [selected.plan?.markers]
  );
  return (
    <div className="modal-backdrop">
      <form className="modal-panel mini-form" onSubmit={onSubmit}>
        <div className="modal-head"><h2>{task ? "Modifier la tâche" : "Assigner une tâche"}</h2><button type="button" onClick={onClose}><X size={18} /></button></div>
        <p className="hint">{selected.title} · {selected.agent?.name || "Non assigné"}</p>
        <p className="hint">{users.length} agent{users.length > 1 ? "s" : ""} éligible{users.length > 1 ? "s" : ""} dans ce quart.</p>
        <input name="title" placeholder="Titre" defaultValue={task?.title || ""} required />
        <textarea name="description" placeholder="Description" defaultValue={task?.description || ""} />
        <input name="dueAt" type="datetime-local" defaultValue={task?.dueAt ? toLocalDateTime(task.dueAt) : ""} />
        <select name="priority" defaultValue={task?.priority || "LOW"}>
          <option value="LOW">Faible</option>
          <option value="MEDIUM">Moyen</option>
          <option value="HIGH">Élevé</option>
          <option value="CRITICAL">Critique</option>
        </select>
        <select name="assignedToId" defaultValue={task?.assignedTo?.id || selected.agent?.id || users[0]?.id || ""} required disabled={!hasUsers}>
          <option value="" disabled>{hasUsers ? "Sélectionner un agent" : "Aucun agent éligible"}</option>
          {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
        </select>
        {!hasUsers && <p className="hint">Les tâches ne peuvent être assignées qu’aux agents déjà reliés à ce quart.</p>}
        {!task && <fieldset className="marker-checkboxes">
          <legend>Repères</legend>
          {pointMarkers.length ? pointMarkers.map((marker) => (
            <label key={marker.id} className="check">
              <input type="checkbox" name="planCheckpointMarkerIds" value={marker.id} />
              {marker.label}
            </label>
          )) : <p className="hint">Aucun repère lié au plan.</p>}
        </fieldset>}
        {!task && <fieldset className="marker-checkboxes">
          <legend>Rondes</legend>
          {activeSchedules.length ? (
            activeSchedules.map((schedule) => (
              <label key={schedule.id} className="check">
                <input type="radio" name="planScheduleId" value={schedule.id} />
                <span>
                  <strong>{schedule.title}</strong>
                  <small className="hint">Chaque {schedule.everyMinutes} min{schedule.checkpointMarkerIds.length ? ` · ${schedule.checkpointMarkerIds.length} repère(s)` : ""}</small>
                </span>
              </label>
            ))
          ) : <p className="hint">Aucune ronde active pour ce plan.</p>}
        </fieldset>}
        {!selected.plan && <p className="hint">Aucun plan n’est lié à ce quart.</p>}
        {!task && <p className="hint">Si tu choisis une ronde, la tâche sera créée comme ronde. Sinon, elle restera une tâche de point.</p>}
        {task && <p className="hint">La ronde et ses repères restent inchangés. La modification sera verrouillée dès le commencement de la tâche.</p>}
        <button className="primary" disabled={!hasUsers}>{task ? "Enregistrer" : "Assigner"}</button>
      </form>
    </div>
  );
}

function toLocalDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

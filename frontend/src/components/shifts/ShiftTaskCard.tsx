import { Pencil, Trash2 } from "lucide-react";
import { formatDate } from "../../lib/date";
import { planMarkerKindLabels, riskLabels, taskKindLabels, taskStatusLabels } from "../../lib/constants";
import type { Shift, ShiftTask, TaskAction } from "../../lib/types";

export function ShiftTaskCard({ shift, task, canManage, onAction, onEdit, onDelete }: { shift: Shift; task: ShiftTask; canManage: boolean; onAction: (taskId: string, action: TaskAction) => void; onEdit: (task: ShiftTask) => void; onDelete: (task: ShiftTask) => void }) {
  const membership = shift.currentMembership;
  const canAct = Boolean(membership && task.assignedTo?.id === membership.userId && membership.clockStatus === "CLOCKED_IN" && shift.status === "ACTIVE");
  const checkpointNames = (task.planCheckpointMarkerIds || [])
    .map((markerId) => {
      const marker = shift.plan?.markers.find((item) => item.id === markerId);
      return marker ? `${marker.label}${marker.kind ? ` (${planMarkerKindLabels[marker.kind] || marker.kind})` : ""}` : markerId;
    });
  return (
    <div className="task-card">
      <div className="task-main">
        <span className={`risk ${task.priority.toLowerCase()}`}>{riskLabels[task.priority]}</span>
        <div>
          <strong>{task.title}</strong>
          <span>{task.description || "Aucune description"}</span>
          {task.dueAt && <small className="hint">{task.planScheduleId ? "Heure prévue" : "Échéance"}: {formatDate(task.dueAt)}</small>}
        </div>
        <span className="status-pill">{taskStatusLabels[task.status]}</span>
      </div>
      <div className="task-audit">
        <span>Assignée à: {task.assignedTo?.name || shift.agent?.name || "Non assigné"}</span>
        <span>Créée par: {task.createdBy?.name || "-"}</span>
        <span>{task.planScheduleId ? "Ronde auto" : taskKindLabels[task.kind] || "Tâche"}</span>
        {task.planSchedule && <span>Fréquence: toutes les {task.planSchedule.everyMinutes} min</span>}
        {task.planSchedule && <span>Fenêtre: +{task.planSchedule.startOffsetMinutes} min → {task.planSchedule.endOffsetMinutes ? `+${task.planSchedule.endOffsetMinutes} min` : "fin du quart"}</span>}
        {checkpointNames.length > 0 && <span>Repères: {checkpointNames.join(" → ")}</span>}
        <span>Acceptée: {task.acceptedAt ? formatDate(task.acceptedAt) : "-"}</span>
        <span>Commencée: {task.startedAt ? formatDate(task.startedAt) : "-"}</span>
        <span>Finie: {task.finishedAt ? formatDate(task.finishedAt) : "-"}</span>
      </div>
      {canAct && <div className="task-actions">
        {!task.acceptedAt && <button onClick={() => onAction(task.id, "ACCEPT")}>Accepter</button>}
        {task.acceptedAt && task.status === "TODO" && <button onClick={() => onAction(task.id, "START")}>Commencer</button>}
        {task.status === "BLOCKED" && <button onClick={() => onAction(task.id, "START")}>Reprendre</button>}
        {task.status === "IN_PROGRESS" && <button onClick={() => onAction(task.id, "FINISH")}>Finir</button>}
        {task.status === "IN_PROGRESS" && <button onClick={() => onAction(task.id, "SUSPEND")}>Suspendre</button>}
      </div>}
      {canManage && !task.startedAt && <div className="task-actions">
        <button type="button" onClick={() => onEdit(task)}><Pencil size={15} /> Modifier</button>
        <button type="button" onClick={() => onDelete(task)}><Trash2 size={15} /> Supprimer</button>
      </div>}
    </div>
  );
}

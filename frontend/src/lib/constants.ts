import type { ClockStatus, RiskLevel, ShiftStatus, TaskKind, TaskStatus } from "./types";

export const shiftTypeOptions = [
  { value: "SURVEILLANCE", label: "Surveillance" },
  { value: "PATROL", label: "Ronde" },
  { value: "ACCESS_CONTROL", label: "Contrôle d'accès" },
  { value: "EVENT", label: "Événement" },
  { value: "EMERGENCY", label: "Urgence" },
  { value: "REGULAR", label: "Régulier" }
] as const;

export const shiftStatusLabels: Record<ShiftStatus, string> = {
  SCHEDULED: "Planifié",
  ACTIVE: "Actif",
  COMPLETED: "Complété",
  CANCELLED: "Annulé"
};

export const clockStatusLabels: Record<ClockStatus, string> = {
  NOT_STARTED: "Non pointé",
  CLOCKED_IN: "Pointé",
  ON_BREAK: "En pause",
  CLOCKED_OUT: "Sorti",
  COMPLETED: "Terminé"
};

export const taskStatusLabels: Record<TaskStatus, string> = {
  TODO: "À faire",
  IN_PROGRESS: "En cours",
  DONE: "Terminée",
  BLOCKED: "Bloquée"
};

export const taskKindLabels: Record<TaskKind, string> = {
  POINT: "Point",
  RONDE: "Ronde"
};

export const riskLabels: Record<RiskLevel, string> = {
  LOW: "Faible",
  MEDIUM: "Moyen",
  HIGH: "Élevé",
  CRITICAL: "Critique"
};

export const planMarkerKinds = [
  { value: "ENTRY", label: "Entrée" },
  { value: "EXIT", label: "Sortie" },
  { value: "CHECKPOINT", label: "Point de contrôle" },
  { value: "FIRE", label: "Incendie" },
  { value: "ELECTRIC", label: "Salle électrique" },
  { value: "STAIRS", label: "Escalier" },
  { value: "PATROL", label: "Repère de ronde" },
  { value: "OTHER", label: "Autre" }
] as const;

export const planMarkerKindLabels = Object.fromEntries(planMarkerKinds.map((item) => [item.value, item.label])) as Record<string, string>;

export const planAssigneeRoleOptions = [
  { value: "AGENT", label: "Agent" },
  { value: "SUPERVISOR", label: "Superviseur" }
] as const;

export function shiftTypeLabel(value: string) {
  return shiftTypeOptions.find((option) => option.value === value)?.label || value;
}

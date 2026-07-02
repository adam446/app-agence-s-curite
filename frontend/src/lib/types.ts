import type { User } from "./api";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type ShiftStatus = "SCHEDULED" | "ACTIVE" | "COMPLETED" | "CANCELLED";
export type ClockStatus = "NOT_STARTED" | "CLOCKED_IN" | "ON_BREAK" | "CLOCKED_OUT" | "COMPLETED";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE" | "BLOCKED";
export type TaskAction = "ACCEPT" | "START" | "FINISH" | "SUSPEND";
export type TaskKind = "POINT" | "RONDE";

export type ShiftTask = {
  id: string;
  title: string;
  description?: string | null;
  dueAt?: string | null;
  priority: RiskLevel;
  kind: TaskKind;
  status: TaskStatus;
  acceptedAt?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  planScheduleId?: string | null;
  planSchedule?: {
    title: string;
    everyMinutes: number;
    startOffsetMinutes: number;
    endOffsetMinutes?: number | null;
    defaultAssigneeRole?: "AGENT" | "SUPERVISOR" | null;
  } | null;
  planCheckpointMarkerIds?: string[];
  assignedTo?: User;
  createdBy?: User;
};

export type ShiftPlanMarker = {
  id: string;
  label: string;
  kind: string;
  x: number;
  y: number;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type ShiftPlanRoundSchedule = {
  id: string;
  title: string;
  description?: string | null;
  everyMinutes: number;
  startOffsetMinutes: number;
  endOffsetMinutes?: number | null;
  checkpointMarkerIds: string[];
  defaultAssigneeRole?: "AGENT" | "SUPERVISOR" | null;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type ShiftPlan = {
  id: string;
  name: string;
  site: string;
  floor?: string | null;
  imageData: string;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
  markers: ShiftPlanMarker[];
  roundSchedules: ShiftPlanRoundSchedule[];
};

export type ShiftReport = {
  id: string;
  title: string;
  content: string;
  type: "DAILY" | "END_SHIFT" | "SPECIAL";
  createdAt: string;
  updatedAt: string;
  author: User;
};

export type ReportRecord = ShiftReport & {
  shift: {
    id: string;
    title: string;
    site: string;
    zone: string;
    scheduledStart: string;
    scheduledEnd: string;
    agent: User | null;
  };
};

export type ShiftPunch = {
  id: string;
  type: "CLOCK_IN" | "BREAK_START" | "BREAK_END" | "CLOCK_OUT";
  punchedAt: string;
  user: User;
};

export type Complaint = {
  id: string;
  subject: string;
  complainant: string;
  complainantContact: string;
  category: string;
  relationshipToTarget?: string | null;
  incidentContext?: string | null;
  immediateRisk: boolean;
  occurredAt: string;
  location: string;
  witnesses?: string | null;
  desiredOutcome: string;
  attachmentReference?: string | null;
  scope: "STANDARD" | "ADMIN_ONLY";
  triagedAt?: string | null;
  targetUser?: User | null;
  details: string;
  riskLevel: RiskLevel;
  status: "OPEN" | "REVIEWING" | "RESOLVED";
  createdAt: string;
  updatedAt: string;
  assignedAt?: string | null;
  takenAt?: string | null;
  resolvedAt?: string | null;
  agent?: User;
  assignedTo?: User | null;
  actions: ComplaintAction[];
};

export type ComplaintAction = {
  id: string;
  type: "CREATED" | "ASSIGNED" | "TAKEN" | "NOTE" | "RESOLVED" | "REOPENED" | "SUSPENDED";
  note?: string | null;
  createdAt: string;
  actor: User;
};

export type ShiftEntryShift = { id: string; title: string; site: string; zone: string } | null;

export type IncidentRecord = {
  id: string;
  type: string;
  description: string;
  location: string;
  occurredAt: string;
  riskLevel: RiskLevel;
  status: "OPEN" | "IN_PROGRESS" | "CLOSED";
  createdAt: string;
  updatedAt: string;
  agent: User;
  shift: ShiftEntryShift;
};

export type PatrolRecord = {
  id: string;
  site: string;
  zone: string;
  startedAt: string;
  endedAt?: string | null;
  checkpoints: string[];
  anomalies?: string | null;
  riskLevel: RiskLevel;
  status: "PLANNED" | "COMPLETED" | "ANOMALY";
  createdAt: string;
  updatedAt: string;
  agent: User;
  shift: ShiftEntryShift;
};

export type AccessLogRecord = {
  id: string;
  personName: string;
  company?: string | null;
  reason: string;
  zone: string;
  enteredAt: string;
  exitedAt?: string | null;
  validated: boolean;
  riskLevel: RiskLevel;
  createdAt: string;
  updatedAt: string;
  agent: User;
  shift: ShiftEntryShift;
};

export type ObservationRecord = {
  id: string;
  category: string;
  note: string;
  location: string;
  observedAt: string;
  riskLevel: RiskLevel;
  followUpNeeded: boolean;
  status: "OPEN" | "IN_PROGRESS" | "CLOSED";
  createdAt: string;
  updatedAt: string;
  agent: User;
  shift: ShiftEntryShift;
};

export type ShiftEntryRecord =
  | { kind: "incident"; record: IncidentRecord }
  | { kind: "patrol"; record: PatrolRecord }
  | { kind: "access"; record: AccessLogRecord }
  | { kind: "observation"; record: ObservationRecord };

export type Shift = {
  id: string;
  title: string;
  shiftType: string;
  site: string;
  zone: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart?: string | null;
  actualEnd?: string | null;
  breakMinutes: number;
  hourlyRate: number;
  hoursWorked: number;
  estimatedPay: number;
  status: ShiftStatus;
  clockInEnabled: boolean;
  clockStatus: ClockStatus;
  maxAgents: number;
  maxSupervisors: number;
  remainingAgents: number;
  remainingSupervisors: number;
  plan?: ShiftPlan | null;
  notes?: string | null;
  agent: User | null;
  members: ShiftMembership[];
  currentMembership: ShiftMembership | null;
  tasks: ShiftTask[];
  reports: ShiftReport[];
  punches: ShiftPunch[];
  incidents: IncidentRecord[];
  patrols: PatrolRecord[];
  accessLogs: AccessLogRecord[];
  observations: ObservationRecord[];
  applications: ShiftApplication[];
};

export type ShiftMembership = {
  id: string;
  role: "AGENT" | "SUPERVISOR";
  status: "ACTIVE" | "LEFT";
  clockStatus: ClockStatus;
  actualStart?: string | null;
  actualEnd?: string | null;
  joinedAt: string;
  leftAt?: string | null;
  departureReason?: string | null;
  departureReviewNeeded: boolean;
  hoursWorked: number;
  estimatedPay: number;
  userId: string;
  user: User;
  departedBy?: User | null;
  departureIncident?: { id: string; status: string; type: string } | null;
};

export type AvailabilityKind = "AVAILABLE" | "UNAVAILABLE";
export type AvailabilityMode = "RECURRING" | "CUSTOM";

export type AvailabilityOccurrence = {
  id: string;
  ruleId: string;
  occurrenceDate: string;
  mode: AvailabilityMode;
  date?: string | null;
  startDate?: string | null;
  until?: string | null;
  frequencyWeeks?: number | null;
  weekdays?: number[];
  startTime: string;
  endTime: string;
  kind: AvailabilityKind;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  user: User;
};

export type ShiftApplication = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  note?: string | null;
  createdAt: string;
  updatedAt: string;
  user: User;
};

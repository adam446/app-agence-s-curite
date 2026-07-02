import { z } from "zod";

export const riskLevelSchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
export const recordStatusSchema = z.enum(["OPEN", "IN_PROGRESS", "CLOSED"]);
export const patrolStatusSchema = z.enum(["PLANNED", "COMPLETED", "ANOMALY"]);
export const shiftStatusSchema = z.enum(["SCHEDULED", "ACTIVE", "COMPLETED", "CANCELLED"]);
export const taskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"]);
export const taskKindSchema = z.enum(["POINT", "RONDE"]);
export const reportTypeSchema = z.enum(["DAILY", "END_SHIFT", "SPECIAL"]);
export const complaintStatusSchema = z.enum(["OPEN", "REVIEWING", "RESOLVED"]);
export const availabilityKindSchema = z.enum(["AVAILABLE", "UNAVAILABLE"]);
export const availabilityModeSchema = z.enum(["RECURRING", "CUSTOM"]);

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

export const forgotPasswordSchema = z.object({ email: z.string().email() });
export const resetPasswordSchema = z.object({ token: z.string().min(32), password: z.string().min(8) });
export const userCreateSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(["AGENT", "SUPERVISOR", "ADMIN"]).default("AGENT")
});
export const userUpdateSchema = userCreateSchema.partial().extend({ isActive: z.boolean().optional() });

export const incidentSchema = z.object({
  type: z.string().min(1),
  description: z.string().min(1),
  location: z.string().min(1),
  occurredAt: z.coerce.date(),
  riskLevel: riskLevelSchema,
  status: recordStatusSchema.default("OPEN"),
  shiftId: z.string().optional().nullable()
});

export const patrolSchema = z.object({
  site: z.string().min(1),
  zone: z.string().min(1),
  startedAt: z.coerce.date(),
  endedAt: z.coerce.date().optional().nullable(),
  checkpoints: z.array(z.string()).default([]),
  anomalies: z.string().optional().nullable(),
  riskLevel: riskLevelSchema.default("LOW"),
  status: patrolStatusSchema.default("PLANNED"),
  shiftId: z.string().optional().nullable()
});

export const accessLogSchema = z.object({
  personName: z.string().min(1),
  company: z.string().optional().nullable(),
  reason: z.string().min(1),
  zone: z.string().min(1),
  enteredAt: z.coerce.date(),
  exitedAt: z.coerce.date().optional().nullable(),
  validated: z.boolean().default(false),
  riskLevel: riskLevelSchema.default("LOW"),
  shiftId: z.string().optional().nullable()
});

export const observationSchema = z.object({
  category: z.string().min(1),
  note: z.string().min(1),
  location: z.string().min(1),
  observedAt: z.coerce.date(),
  riskLevel: riskLevelSchema,
  followUpNeeded: z.boolean().default(false),
  status: recordStatusSchema.default("OPEN"),
  shiftId: z.string().optional().nullable()
});

export const shiftSchema = z.object({
  title: z.string().min(1),
  shiftType: z.string().min(1).default("REGULAR"),
  site: z.string().min(1),
  zone: z.string().min(1),
  scheduledStart: z.coerce.date(),
  scheduledEnd: z.coerce.date(),
  actualStart: z.coerce.date().optional().nullable(),
  actualEnd: z.coerce.date().optional().nullable(),
  breakMinutes: z.coerce.number().int().min(0).default(0),
  hourlyRate: z.coerce.number().min(0),
  status: shiftStatusSchema.default("SCHEDULED"),
  clockInEnabled: z.boolean().default(true),
  maxAgents: z.coerce.number().int().min(1).default(1),
  maxSupervisors: z.coerce.number().int().min(1).default(1),
  planId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  agentId: z.string().min(1).optional().nullable()
});

export const shiftUpdateSchema = shiftSchema.partial();

export const shiftMemberSchema = z.object({ userId: z.string().min(1) });
export const shiftDepartureSchema = z.object({ reason: z.string().trim().min(3) });

export const shiftTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  dueAt: z.coerce.date().optional().nullable(),
  priority: riskLevelSchema.default("LOW"),
  kind: taskKindSchema.default("POINT"),
  status: taskStatusSchema.default("TODO"),
  shiftId: z.string().min(1),
  assignedToId: z.string().min(1),
  planScheduleId: z.string().optional().nullable(),
  planCheckpointMarkerIds: z.array(z.string()).default([])
});

export const shiftTaskUpdateSchema = shiftTaskSchema.omit({ shiftId: true, assignedToId: true }).partial().extend({
  assignedToId: z.string().min(1).optional(),
  action: z.enum(["ACCEPT", "START", "FINISH", "SUSPEND"]).optional()
});

export const shiftReportSchema = z.object({
  type: reportTypeSchema.default("END_SHIFT"),
  title: z.string().min(1),
  content: z.string().min(1),
  shiftId: z.string().min(1)
});

export const shiftReportUpdateSchema = shiftReportSchema.omit({ shiftId: true }).partial();

export const shiftPlanSchema = z.object({
  name: z.string().min(1),
  site: z.string().min(1),
  floor: z.string().optional().nullable(),
  imageData: z.string().min(1),
  notes: z.string().optional().nullable(),
  shiftId: z.string().optional().nullable()
});

export const shiftPlanUpdateSchema = shiftPlanSchema.omit({ shiftId: true }).partial();

export const shiftPlanMarkerSchema = z.object({
  label: z.string().min(1),
  kind: z.string().min(1),
  x: z.coerce.number().min(0).max(100),
  y: z.coerce.number().min(0).max(100),
  notes: z.string().optional().nullable()
});

export const shiftPlanRoundScheduleSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  everyMinutes: z.coerce.number().int().min(1),
  startOffsetMinutes: z.coerce.number().int().min(0).default(0),
  endOffsetMinutes: z.coerce.number().int().min(1).optional().nullable(),
  checkpointMarkerIds: z.array(z.string()).default([]),
  defaultAssigneeRole: z.enum(["AGENT", "SUPERVISOR"]).optional().nullable(),
  active: z.boolean().default(true)
});

export const complaintSchema = z.object({
  subject: z.string().min(1),
  complainant: z.string().min(1),
  complainantContact: z.string().min(1),
  category: z.string().min(1),
  relationshipToTarget: z.string().optional().nullable(),
  incidentContext: z.string().optional().nullable(),
  immediateRisk: z.coerce.boolean().default(false),
  occurredAt: z.coerce.date(),
  location: z.string().min(1),
  witnesses: z.string().optional().nullable(),
  desiredOutcome: z.string().min(1),
  attachmentReference: z.string().optional().nullable(),
  targetUserId: z.string().min(1),
  details: z.string().min(1),
  riskLevel: riskLevelSchema.default("MEDIUM"),
  status: complaintStatusSchema.default("OPEN")
});

export const complaintUpdateSchema = complaintSchema.partial();
export const complaintManageSchema = z.object({
  riskLevel: riskLevelSchema.optional(),
  assignedToId: z.string().min(1).nullable().optional()
});
export const complaintActionSchema = z.object({ note: z.string().min(1) });
export const complaintSuspendSchema = z.object({
  reason: z.string().min(1),
  until: z.coerce.date().optional().nullable()
});
export const shiftApplicationSchema = z.object({
  note: z.string().optional().nullable()
});
export const shiftApplicationDecisionSchema = z.object({
  note: z.string().optional().nullable()
});

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const dayOfWeekSchema = z.coerce.number().int().min(0).max(6);

const availabilityCommonSchema = z.object({
  userId: z.string().optional().nullable(),
  startTime: timeSchema,
  endTime: timeSchema,
  kind: availabilityKindSchema.default("AVAILABLE"),
  notes: z.string().optional().nullable()
});

export const availabilitySchema = z.discriminatedUnion("mode", [
  availabilityCommonSchema.extend({
    mode: z.literal("CUSTOM"),
    date: z.coerce.date()
  }),
  availabilityCommonSchema.extend({
    mode: z.literal("RECURRING"),
    startDate: z.coerce.date(),
    until: z.coerce.date().optional().nullable(),
    frequencyWeeks: z.coerce.number().int().min(1).default(1),
    weekdays: z.array(dayOfWeekSchema).min(1)
  })
]).refine((value) => value.startTime < value.endTime, {
  message: "L'heure de début doit précéder l'heure de fin",
  path: ["endTime"]
});

export const availabilityUpdateSchema = availabilitySchema;

export const filterSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  type: z.string().optional(),
  riskLevel: riskLevelSchema.optional(),
  agentId: z.string().optional(),
  status: z.string().optional(),
  search: z.string().optional(),
  shiftId: z.string().optional(),
  assignedToId: z.string().optional(),
  site: z.string().optional()
});

export const reportFilterSchema = filterSchema.extend({ type: reportTypeSchema.optional() });
export const complaintFilterSchema = filterSchema.extend({ status: complaintStatusSchema.optional() });

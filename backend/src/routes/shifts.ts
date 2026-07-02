import { Router } from "express";
import { Role, type Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { calculateShiftHours } from "../lib/shiftHours.js";
import { canViewAll, requireAuth, requireRole } from "../middleware/auth.js";
import {
  complaintActionSchema,
  complaintFilterSchema,
  complaintManageSchema,
  complaintSchema,
  complaintSuspendSchema,
  filterSchema,
  reportFilterSchema,
  shiftPlanMarkerSchema,
  shiftPlanRoundScheduleSchema,
  shiftPlanSchema,
  shiftPlanUpdateSchema,
  shiftApplicationDecisionSchema,
  shiftApplicationSchema,
  shiftReportSchema,
  shiftReportUpdateSchema,
  shiftDepartureSchema,
  shiftMemberSchema,
  shiftSchema,
  shiftTaskSchema,
  shiftTaskUpdateSchema,
  shiftUpdateSchema
} from "../lib/validation.js";

export const shiftsRouter = Router();

const includeShiftDetails = {
  agent: { select: { id: true, name: true, email: true, role: true } },
  tasks: {
    include: {
      assignedTo: { select: { id: true, name: true, email: true, role: true } },
      createdBy: { select: { id: true, name: true, email: true, role: true } },
      planSchedule: {
        select: {
          title: true,
          everyMinutes: true,
          startOffsetMinutes: true,
          endOffsetMinutes: true,
          defaultAssigneeRole: true
        }
      }
    },
    orderBy: { createdAt: "asc" as const }
  },
  reports: {
    include: { author: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { createdAt: "desc" as const }
  },
  applications: {
    include: { user: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { createdAt: "desc" as const }
  },
  members: {
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
      departedBy: { select: { id: true, name: true, email: true, role: true } },
      departureIncident: { select: { id: true, status: true, type: true } }
    },
    orderBy: { joinedAt: "asc" as const }
  },
  plan: {
    include: {
      markers: { orderBy: { createdAt: "asc" as const } },
      roundSchedules: { orderBy: { createdAt: "asc" as const } }
    }
  },
  punches: {
    include: { user: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { punchedAt: "asc" as const }
  },
  incidents: { include: { agent: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { occurredAt: "desc" as const } },
  patrols: { include: { agent: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { startedAt: "desc" as const } },
  accessLogs: { include: { agent: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { enteredAt: "desc" as const } },
  observations: { include: { agent: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { observedAt: "desc" as const } }
} satisfies Prisma.WorkShiftInclude;

const complaintInclude = {
  agent: { select: { id: true, name: true, email: true, role: true } },
  assignedTo: { select: { id: true, name: true, email: true, role: true } },
  targetUser: { select: { id: true, name: true, email: true, role: true, isActive: true, suspendedAt: true, suspendedUntil: true, suspensionReason: true } },
  actions: {
    include: { actor: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { createdAt: "desc" as const }
  }
} satisfies Prisma.ComplaintInclude;

const planInclude = {
  markers: { orderBy: { createdAt: "asc" as const } },
  roundSchedules: { orderBy: { createdAt: "asc" as const } },
  shifts: { select: { id: true, title: true, site: true, zone: true, status: true } }
} satisfies Prisma.ShiftPlanInclude;

type DetailedShift = Prisma.WorkShiftGetPayload<{ include: typeof includeShiftDetails }>;

function enrichShift(shift: DetailedShift, currentUserId?: string, currentRole?: Role) {
  const members = shift.members.map((member) => {
    const punches = shift.punches.filter((punch) => punch.userId === member.userId);
    const memberHours = calculateShiftHours({ ...shift, punches, actualStart: member.actualStart, actualEnd: member.actualEnd });
    return { ...member, hoursWorked: memberHours, estimatedPay: Math.round(memberHours * Number(shift.hourlyRate) * 100) / 100 };
  });
  const hoursWorked = members.reduce((total, member) => total + member.hoursWorked, 0);
  const currentMembership = members.find((member) => member.userId === currentUserId && member.status === "ACTIVE") || null;
  return {
    ...shift,
    members,
    agent: members.find((member) => member.status === "ACTIVE" && member.role === Role.AGENT)?.user || null,
    currentMembership,
    clockStatus: currentMembership?.clockStatus || "NOT_STARTED",
    remainingAgents: Math.max(0, shift.maxAgents - members.filter((member) => member.status === "ACTIVE" && member.role === Role.AGENT).length),
    remainingSupervisors: Math.max(0, shift.maxSupervisors - members.filter((member) => member.status === "ACTIVE" && member.role === Role.SUPERVISOR).length),
    hourlyRate: Number(shift.hourlyRate),
    hoursWorked,
    estimatedPay: Math.round(hoursWorked * Number(shift.hourlyRate) * 100) / 100
  };
}

function shiftScope(user: Express.Request["user"], requestedAgentId?: string): Prisma.WorkShiftWhereInput {
  if (!user) return {};
  if (canViewAll(user.role)) return requestedAgentId ? { members: { some: { userId: requestedAgentId, status: "ACTIVE" as const } } } : {};
  return requestedAgentId
    ? { members: { some: { userId: requestedAgentId, status: "ACTIVE" as const } } }
    : { OR: [{ members: { some: { userId: user.id, status: "ACTIVE" as const } } }, { status: "SCHEDULED" }] };
}

async function assertShiftAccess(shiftId: string, user: Express.Request["user"]) {
  const shift = await prisma.workShift.findUnique({ where: { id: shiftId }, include: { members: true } });
  if (!shift || (!canViewAll(user!.role) && !shift.members.some((member) => member.userId === user!.id && member.status === "ACTIVE"))) {
    return null;
  }
  return shift;
}

async function loadShiftParticipants(shiftId: string) {
  return prisma.workShift.findUnique({
    where: { id: shiftId },
    include: {
      agent: { select: { id: true } },
      applications: { select: { userId: true, status: true } }
      ,members: { select: { userId: true, status: true } }
    }
  });
}

function shiftTaskAssigneeAllowed(shift: { members: Array<{ userId: string; status: string }> }, userId: string) {
  return shift.members.some((member) => member.userId === userId && member.status === "ACTIVE");
}

function pickRoundAssignee(
  members: Array<{ role: Role; user: { id: string; name: string } }>,
  role?: Role | null
) {
  if (role) {
    const match = members.find((member) => member.role === role);
    if (match) return match.user;
  }
  return members.find((member) => member.role === Role.AGENT)?.user
    || members.find((member) => member.role === Role.SUPERVISOR)?.user
    || null;
}

function roundTaskTitle(scheduleTitle: string, occurrenceIndex: number, totalOccurrences: number) {
  return totalOccurrences > 1 ? `${scheduleTitle} #${String(occurrenceIndex + 1).padStart(2, "0")}` : scheduleTitle;
}

function roundTaskDescription(
  schedule: { description?: string | null; everyMinutes: number; checkpointMarkerIds: string[] },
  markerNames: string[],
  shiftTitle: string
) {
  const parts = [
    schedule.description || "",
    `Quart: ${shiftTitle}`,
    `Répétition: toutes les ${schedule.everyMinutes} min`,
    markerNames.length ? `Repères: ${markerNames.join(" → ")}` : ""
  ].filter(Boolean);
  return parts.join("\n");
}

function punchWindowError(shift: { scheduledStart: Date; scheduledEnd: Date }, action: "clock-in" | "clock-out", now: Date) {
  const earlyLimit = new Date(shift.scheduledStart.getTime() - 15 * 60 * 1000);
  const overtimeLimit = new Date(shift.scheduledEnd.getTime() + 60 * 60 * 1000);
  if (action === "clock-in" && now < earlyLimit) {
    return "Vous ne pouvez pas pointer plus de 15 minutes avant le début prévu du quart";
  }
  if (action === "clock-out" && now > overtimeLimit) {
    return "Vous ne pouvez pas pointer plus d'une heure après la fin prévue du quart";
  }
  return null;
}

async function isShiftManager(shiftId: string, user: NonNullable<Express.Request["user"]>) {
  if (user.role === Role.ADMIN) return true;
  if (user.role !== Role.SUPERVISOR) return false;
  return Boolean(await prisma.shiftMembership.findFirst({ where: { shiftId, userId: user.id, role: Role.SUPERVISOR, status: "ACTIVE" } }));
}

async function addShiftMember(shiftId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const [shift, user, existing] = await Promise.all([
      tx.workShift.findUnique({ where: { id: shiftId }, include: { members: { where: { status: "ACTIVE" } } } }),
      tx.user.findFirst({ where: { id: userId, isActive: true } }),
      tx.shiftMembership.findUnique({ where: { shiftId_userId: { shiftId, userId } } })
    ]);
    if (!shift) throw httpError("Quart introuvable", 404);
    if (shift.status === "COMPLETED" || shift.status === "CANCELLED") throw httpError("Ce quart est fermé", 409);
    if (!user || (user.role !== Role.AGENT && user.role !== Role.SUPERVISOR)) throw httpError("Membre actif invalide", 400);
    const used = shift.members.filter((member) => member.role === user.role).length;
    const maximum = user.role === Role.AGENT ? shift.maxAgents : shift.maxSupervisors;
    if (used >= maximum) throw httpError(`La capacité de ${user.role === Role.AGENT ? "agents" : "superviseurs"} est atteinte`, 409);
    if (existing?.status === "ACTIVE") throw httpError("Cette personne fait déjà partie du quart", 409);
    return existing
      ? tx.shiftMembership.update({ where: { id: existing.id }, data: { role: user.role, status: "ACTIVE", clockStatus: "NOT_STARTED", joinedAt: new Date(), leftAt: null, departedById: null, departureReason: null, departureReviewNeeded: false } })
      : tx.shiftMembership.create({ data: { shiftId, userId, role: user.role } });
  }, { isolationLevel: "Serializable" });
}

function httpError(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

shiftsRouter.use(requireAuth);

shiftsRouter.get("/shifts", async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const where: Prisma.WorkShiftWhereInput = {
      ...shiftScope(req.user, filters.agentId),
      ...(filters.from || filters.to
        ? {
            scheduledStart: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {})
            }
          }
        : {}),
      ...(filters.status ? { status: filters.status as Prisma.EnumShiftStatusFilter["equals"] } : {})
    };
    const shifts = await prisma.workShift.findMany({ where, include: includeShiftDetails, orderBy: { scheduledStart: "desc" } });
    const enriched = shifts.map((shift) => enrichShift(shift, req.user!.id, req.user!.role));
    return res.json(req.user!.role === Role.AGENT ? enriched.filter((shift) => shift.currentMembership || shift.remainingAgents > 0) : enriched);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.get("/shifts/current", async (req, res, next) => {
  try {
    const membership = await prisma.shiftMembership.findFirst({
      where: { userId: req.user!.id, status: "ACTIVE", clockStatus: "CLOCKED_IN", shift: { status: "ACTIVE" } },
      include: { shift: { include: includeShiftDetails } }
    });
    return res.json(membership ? enrichShift(membership.shift, req.user!.id, req.user!.role) : null);
  } catch (error) { return next(error); }
});

shiftsRouter.post("/shifts", requireRole([Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftSchema.parse(req.body);
    const { agentId: _agentId, ...rest } = input;
    const shift = await prisma.workShift.create({ data: rest, include: includeShiftDetails });
    return res.status(201).json(enrichShift(shift, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shifts/:id/apply", async (req, res, next) => {
  try {
    if (req.user!.role !== Role.AGENT) {
      return res.status(403).json({ message: "Seuls les agents peuvent postuler" });
    }
    const shift = await prisma.workShift.findUnique({ where: { id: req.params.id }, include: { applications: true, members: { where: { status: "ACTIVE", role: Role.AGENT } } } });
    if (!shift) return res.status(404).json({ message: "Quart introuvable" });
    if (shift.members.length >= shift.maxAgents) return res.status(409).json({ message: "La capacité d'agents est atteinte" });
    const existing = shift.applications.find((application) => application.userId === req.user!.id);
    if (existing) return res.status(400).json({ message: "Vous avez déjà postulé à ce quart" });
    const input = shiftApplicationSchema.parse(req.body);
    await prisma.shiftApplication.create({
      data: {
        shiftId: shift.id,
        userId: req.user!.id,
        note: input.note || null
      }
    });
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: shift.id }, include: includeShiftDetails });
    return res.status(201).json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shift-applications/:id/approve", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const application = await prisma.shiftApplication.findUnique({ where: { id: req.params.id }, include: { shift: true, user: true } });
    if (!application) return res.status(404).json({ message: "Candidature introuvable" });
    if (application.status !== "PENDING") return res.status(400).json({ message: "Cette candidature est déjà traitée" });
    if (!(await isShiftManager(application.shiftId, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    await addShiftMember(application.shiftId, application.userId);
    await prisma.shiftApplication.update({ where: { id: application.id }, data: { status: "APPROVED" } });
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: application.shiftId }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shift-applications/:id/reject", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const application = await prisma.shiftApplication.findUnique({ where: { id: req.params.id } });
    if (!application) return res.status(404).json({ message: "Candidature introuvable" });
    if (!(await isShiftManager(application.shiftId, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    const input = shiftApplicationDecisionSchema.parse(req.body);
    await prisma.shiftApplication.update({ where: { id: application.id }, data: { status: "REJECTED", note: input.note || application.note } });
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: application.shiftId }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/shifts/:id", requireRole([Role.ADMIN]), async (req, res, next) => {
  try {
    const existing = await assertShiftAccess(req.params.id, req.user);
    if (!existing) return res.status(404).json({ message: "Quart introuvable" });

    const input = shiftUpdateSchema.parse(req.body);
    if (input.maxAgents !== undefined || input.maxSupervisors !== undefined) {
      const counts = await prisma.shiftMembership.groupBy({ by: ["role"], where: { shiftId: req.params.id, status: "ACTIVE" }, _count: true });
      const agents = counts.find((item) => item.role === Role.AGENT)?._count || 0;
      const supervisors = counts.find((item) => item.role === Role.SUPERVISOR)?._count || 0;
      if ((input.maxAgents ?? existing.maxAgents) < agents || (input.maxSupervisors ?? existing.maxSupervisors) < supervisors) return res.status(409).json({ message: "La capacité ne peut pas être inférieure à l'équipe actuelle" });
    }
    const { agentId: _agentId, ...data } = input;
    const shift = await prisma.workShift.update({ where: { id: req.params.id }, data, include: includeShiftDetails });
    return res.json(enrichShift(shift, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shifts/:id/join-supervisor", requireRole([Role.SUPERVISOR]), async (req, res, next) => {
  try {
    await addShiftMember(req.params.id, req.user!.id);
    const shift = await prisma.workShift.findUniqueOrThrow({ where: { id: req.params.id }, include: includeShiftDetails });
    return res.json(enrichShift(shift, req.user!.id, req.user!.role));
  } catch (error) { return next(error); }
});

shiftsRouter.post("/shifts/:id/members", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    if (!(await isShiftManager(req.params.id, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    const input = shiftMemberSchema.parse(req.body);
    await addShiftMember(req.params.id, input.userId);
    const shift = await prisma.workShift.findUniqueOrThrow({ where: { id: req.params.id }, include: includeShiftDetails });
    return res.status(201).json(enrichShift(shift, req.user!.id, req.user!.role));
  } catch (error) { return next(error); }
});

shiftsRouter.delete("/shifts/:id/members/:membershipId", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    if (!(await isShiftManager(req.params.id, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    const member = await prisma.shiftMembership.findFirst({ where: { id: req.params.membershipId, shiftId: req.params.id } });
    if (!member) return res.status(404).json({ message: "Membre introuvable" });
    if (member.actualStart) return res.status(409).json({ message: "Utilisez le départ supervisé pour un membre ayant commencé" });
    await prisma.shiftMembership.update({ where: { id: member.id }, data: { status: "LEFT", leftAt: new Date() } });
    return res.status(204).send();
  } catch (error) { return next(error); }
});

shiftsRouter.post("/shifts/:id/members/:membershipId/depart", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    if (!(await isShiftManager(req.params.id, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    const input = shiftDepartureSchema.parse(req.body);
    const member = await prisma.shiftMembership.findFirst({ where: { id: req.params.membershipId, shiftId: req.params.id, status: "ACTIVE" }, include: { shift: true, user: true } });
    if (!member) return res.status(404).json({ message: "Membre actif introuvable" });
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      if (member.clockStatus === "ON_BREAK") await tx.shiftPunch.create({ data: { shiftId: member.shiftId, userId: member.userId, type: "BREAK_END", punchedAt: now } });
      if (member.clockStatus === "ON_BREAK" || member.clockStatus === "CLOCKED_IN") await tx.shiftPunch.create({ data: { shiftId: member.shiftId, userId: member.userId, type: "CLOCK_OUT", punchedAt: now } });
      const incident = await tx.incident.create({ data: { type: "Départ supervisé à documenter", description: input.reason, location: `${member.shift.site} / ${member.shift.zone}`, occurredAt: now, riskLevel: "MEDIUM", status: "OPEN", agentId: req.user!.id, shiftId: member.shiftId } });
      await tx.shiftMembership.update({ where: { id: member.id }, data: { status: "LEFT", clockStatus: "CLOCKED_OUT", actualEnd: now, leftAt: now, departedById: req.user!.id, departureReason: input.reason, departureReviewNeeded: true, departureIncident: { connect: { id: incident.id } } } });
    });
    const shift = await prisma.workShift.findUniqueOrThrow({ where: { id: req.params.id }, include: includeShiftDetails });
    return res.json(enrichShift(shift, req.user!.id, req.user!.role));
  } catch (error) { return next(error); }
});

shiftsRouter.post("/shifts/:id/clock-in", async (req, res, next) => {
  try {
    const shift = await prisma.workShift.findUnique({ where: { id: req.params.id } });
    const member = await prisma.shiftMembership.findFirst({ where: { shiftId: req.params.id, userId: req.user!.id, status: "ACTIVE" } });
    if (!shift || !member) return res.status(404).json({ message: "Quart assigné introuvable" });
    if (!shift.clockInEnabled) return res.status(400).json({ message: "Le pointage est désactivé pour ce quart" });
    if (shift.status === "COMPLETED" || shift.status === "CANCELLED") return res.status(400).json({ message: "Ce quart est fermé" });
    if (member.clockStatus !== "NOT_STARTED" && member.clockStatus !== "CLOCKED_OUT") return res.status(400).json({ message: "Vous avez déjà démarré ce quart" });
    const other = await prisma.shiftMembership.findFirst({ where: { userId: req.user!.id, clockStatus: { in: ["CLOCKED_IN", "ON_BREAK"] }, shiftId: { not: shift.id } }, include: { shift: true } });
    if (other) return res.status(409).json({ message: `Vous êtes déjà pointé dans ${other.shift.title}` });

    const now = new Date();
    const windowError = punchWindowError(shift, "clock-in", now);
    if (windowError) return res.status(400).json({ message: windowError });
    await prisma.$transaction([
      prisma.shiftPunch.create({ data: { shiftId: shift.id, userId: req.user!.id, type: "CLOCK_IN", punchedAt: now } }),
      prisma.shiftMembership.update({ where: { id: member.id }, data: { clockStatus: "CLOCKED_IN", actualStart: member.actualStart ?? now, actualEnd: null } }),
      prisma.workShift.update({
        where: { id: shift.id },
        data: { status: "ACTIVE", clockStatus: "CLOCKED_IN", actualStart: shift.actualStart ?? now, actualEnd: null }
      })
    ]);
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: shift.id }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shifts/:id/break-start", async (req, res, next) => {
  try {
    const member = await prisma.shiftMembership.findFirst({ where: { shiftId: req.params.id, userId: req.user!.id, status: "ACTIVE" } });
    if (!member) return res.status(404).json({ message: "Quart assigné introuvable" });
    if (member.clockStatus !== "CLOCKED_IN") return res.status(400).json({ message: "Vous devez être pointé pour commencer une pause" });
    const now = new Date();
    await prisma.$transaction([
      prisma.shiftPunch.create({ data: { shiftId: req.params.id, userId: req.user!.id, type: "BREAK_START", punchedAt: now } }),
      prisma.shiftMembership.update({ where: { id: member.id }, data: { clockStatus: "ON_BREAK" } })
    ]);
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: req.params.id }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shifts/:id/break-end", async (req, res, next) => {
  try {
    const member = await prisma.shiftMembership.findFirst({ where: { shiftId: req.params.id, userId: req.user!.id, status: "ACTIVE" } });
    if (!member) return res.status(404).json({ message: "Quart assigné introuvable" });
    if (member.clockStatus !== "ON_BREAK") return res.status(400).json({ message: "Aucune pause active" });
    const now = new Date();
    await prisma.$transaction([
      prisma.shiftPunch.create({ data: { shiftId: req.params.id, userId: req.user!.id, type: "BREAK_END", punchedAt: now } }),
      prisma.shiftMembership.update({ where: { id: member.id }, data: { clockStatus: "CLOCKED_IN" } })
    ]);
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: req.params.id }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shifts/:id/clock-out", async (req, res, next) => {
  try {
    const shift = await prisma.workShift.findUnique({ where: { id: req.params.id } });
    const member = await prisma.shiftMembership.findFirst({ where: { shiftId: req.params.id, userId: req.user!.id, status: "ACTIVE" } });
    if (!shift || !member) return res.status(404).json({ message: "Quart assigné introuvable" });
    if (member.clockStatus !== "CLOCKED_IN") return res.status(400).json({ message: "Aucun pointage actif pour ce quart" });
    const now = new Date();
    const windowError = punchWindowError(shift, "clock-out", now);
    if (windowError) return res.status(400).json({ message: windowError });
    await prisma.$transaction([
      prisma.shiftPunch.create({ data: { shiftId: req.params.id, userId: req.user!.id, type: "CLOCK_OUT", punchedAt: now } }),
      prisma.shiftMembership.update({ where: { id: member.id }, data: { clockStatus: "CLOCKED_OUT", actualEnd: now } }),
      prisma.workShift.update({ where: { id: req.params.id }, data: { actualEnd: now } })
    ]);
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: req.params.id }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shifts/:id/complete", async (req, res, next) => {
  try {
    const shift = await prisma.workShift.findUnique({ where: { id: req.params.id }, include: { members: { where: { status: "ACTIVE" } } } });
    if (!shift || !(await isShiftManager(req.params.id, req.user!))) return res.status(403).json({ message: "Gestionnaire du quart requis" });
    if (shift.status === "COMPLETED" || shift.status === "CANCELLED") return res.status(400).json({ message: "Ce quart est déjà fermé" });
    if (shift.members.some((member) => member.clockStatus === "CLOCKED_IN" || member.clockStatus === "ON_BREAK")) return res.status(409).json({ message: "Tous les membres doivent avoir terminé leur pointage" });
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.workShift.update({
        where: { id: shift.id },
        data: { status: "COMPLETED", clockStatus: "COMPLETED", actualEnd: now }
      });
    });
    const updated = await prisma.workShift.findUniqueOrThrow({ where: { id: shift.id }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shift-tasks", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftTaskSchema.parse(req.body);
    if (!(await isShiftManager(input.shiftId, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    const shift = await prisma.workShift.findUnique({
      where: { id: input.shiftId },
      include: {
        plan: { include: { markers: true, roundSchedules: true } },
        members: { where: { status: "ACTIVE" }, include: { user: { select: { id: true, name: true, email: true, role: true } } } }
      }
    });
    if (!shift) return res.status(404).json({ message: "Quart introuvable" });
    if (!shiftTaskAssigneeAllowed(shift, input.assignedToId)) {
      return res.status(400).json({ message: "La personne doit faire partie du quart" });
    }
    if (input.kind === "RONDE" && !input.planScheduleId) {
      return res.status(400).json({ message: "Une ronde doit être liée à un template de ronde" });
    }
    const schedule = input.planScheduleId && shift.plan ? shift.plan.roundSchedules.find((item) => item.id === input.planScheduleId) || null : null;
    if (input.kind === "RONDE" && !schedule) {
      return res.status(400).json({ message: "Le template de ronde sélectionné est introuvable" });
    }
    if (input.planCheckpointMarkerIds.length && !shift.plan) {
      return res.status(400).json({ message: "Les repères doivent appartenir à un plan" });
    }
    if (input.planCheckpointMarkerIds.length && shift.plan) {
      const allowedMarkers = new Set(shift.plan.markers.map((marker) => marker.id));
      const invalid = input.planCheckpointMarkerIds.find((markerId) => !allowedMarkers.has(markerId));
      if (invalid) return res.status(400).json({ message: "Un repère sélectionné n’appartient pas au plan du quart" });
    }
    const planScheduleId = input.kind === "RONDE" ? schedule?.id || null : null;
    const planCheckpointMarkerIds = input.kind === "RONDE" ? schedule?.checkpointMarkerIds || [] : input.planCheckpointMarkerIds || [];
    const task = await prisma.shiftTask.create({
      data: {
        ...input,
        createdById: req.user!.id,
        planScheduleId,
        planCheckpointMarkerIds
      }
    });
    return res.status(201).json(task);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/shift-tasks/:id", async (req, res, next) => {
  try {
    const task = await prisma.shiftTask.findUnique({ where: { id: req.params.id }, include: { shift: true } });
    if (!task) return res.status(404).json({ message: "Tache introuvable" });
    const manager = await isShiftManager(task.shiftId, req.user!);
    if (task.assignedToId !== req.user!.id && !manager) {
      return res.status(404).json({ message: "Tache introuvable" });
    }
    const input = shiftTaskUpdateSchema.parse(req.body);
    if (input.assignedToId) {
      const shiftParticipants = await loadShiftParticipants(task.shiftId);
      if (!shiftParticipants || !shiftTaskAssigneeAllowed(shiftParticipants, input.assignedToId)) {
        return res.status(400).json({ message: "L'agent doit déjà faire partie du quart" });
      }
    }
    const now = new Date();
    if (input.action) {
      if (task.assignedToId !== req.user!.id) return res.status(403).json({ message: "Seule la personne assignée peut effectuer cette action" });
      const membership = await prisma.shiftMembership.findFirst({ where: { shiftId: task.shiftId, userId: req.user!.id, status: "ACTIVE" } });
      if (task.shift.status !== "ACTIVE" || membership?.clockStatus !== "CLOCKED_IN") return res.status(409).json({ message: "Vous devez être pointé dans ce quart pour agir sur la tâche" });
    } else if (!manager) {
      return res.status(403).json({ message: "Une action de tâche est requise" });
    }
    if (!input.action && task.startedAt) {
      return res.status(409).json({ message: "Une tâche commencée ne peut plus être modifiée" });
    }
    if (input.action === "ACCEPT" && task.acceptedAt) return res.status(400).json({ message: "Cette tâche est déjà acceptée" });
    if (input.action === "START" && (!task.acceptedAt || task.finishedAt || (task.status !== "TODO" && task.status !== "BLOCKED"))) return res.status(400).json({ message: "La tâche doit être acceptée ou suspendue avant de commencer" });
    if (input.action === "FINISH" && (!task.startedAt || task.finishedAt || task.status !== "IN_PROGRESS")) return res.status(400).json({ message: "La tâche doit être en cours avant d’être terminée" });
    if (input.action === "SUSPEND" && task.status !== "IN_PROGRESS") return res.status(400).json({ message: "Seule une tâche en cours peut être suspendue" });
    const actionData =
      input.action === "ACCEPT"
        ? { acceptedAt: task.acceptedAt ?? now, status: "TODO" as const }
        : input.action === "START"
          ? { startedAt: task.startedAt ?? now, status: "IN_PROGRESS" as const }
          : input.action === "FINISH"
            ? { finishedAt: now, status: "DONE" as const }
            : input.action === "SUSPEND"
              ? { status: "BLOCKED" as const }
            : {};
    const baseData = manager ? input : { action: input.action };
    const { action: _action, ...cleanBaseData } = baseData;
    const data = { ...cleanBaseData, ...actionData };
    if (!input.action) {
      const result = await prisma.shiftTask.updateMany({ where: { id: req.params.id, startedAt: null }, data });
      if (!result.count) return res.status(409).json({ message: "Une tâche commencée ne peut plus être modifiée" });
      const updated = await prisma.shiftTask.findUniqueOrThrow({ where: { id: req.params.id } });
      return res.json(updated);
    }
    const updated = await prisma.shiftTask.update({ where: { id: req.params.id }, data });
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.delete("/shift-tasks/:id", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const task = await prisma.shiftTask.findUnique({ where: { id: req.params.id }, select: { id: true, shiftId: true, startedAt: true } });
    if (!task) return res.status(404).json({ message: "Tache introuvable" });
    if (!(await isShiftManager(task.shiftId, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    if (task.startedAt) return res.status(409).json({ message: "Une tâche commencée ne peut plus être supprimée" });
    const result = await prisma.shiftTask.deleteMany({ where: { id: task.id, startedAt: null } });
    if (!result.count) return res.status(409).json({ message: "Une tâche commencée ne peut plus être supprimée" });
    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.get("/plans", async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const plans = await prisma.shiftPlan.findMany({
      where: filters.site ? { site: { contains: filters.site, mode: "insensitive" } } : {},
      include: planInclude,
      orderBy: [{ site: "asc" }, { floor: "asc" }, { name: "asc" }]
    });
    return res.json(plans);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/plans", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftPlanSchema.parse(req.body);
    const created = await prisma.$transaction(async (tx) => {
      const plan = await tx.shiftPlan.create({
        data: {
          name: input.name,
          site: input.site,
          floor: input.floor || null,
          imageData: input.imageData,
          notes: input.notes || null
        },
        include: planInclude
      });
      if (input.shiftId) {
        const shift = await tx.workShift.findUnique({ where: { id: input.shiftId }, include: { members: { where: { status: "ACTIVE" } } } });
        if (!shift) throw httpError("Quart introuvable", 404);
        if (req.user!.role === Role.SUPERVISOR && !(await isShiftManager(shift.id, req.user!))) {
          throw httpError("Vous ne coordonnez pas ce quart", 403);
        }
        await tx.workShift.update({ where: { id: shift.id }, data: { planId: plan.id } });
      }
      return tx.shiftPlan.findUniqueOrThrow({ where: { id: plan.id }, include: planInclude });
    });
    return res.status(201).json(created);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/plans/:id", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftPlanUpdateSchema.parse(req.body);
    const plan = await prisma.shiftPlan.findUnique({ where: { id: req.params.id } });
    if (!plan) return res.status(404).json({ message: "Plan introuvable" });
    const updated = await prisma.shiftPlan.update({
      where: { id: plan.id },
      data: {
        ...input,
        ...(input.floor !== undefined ? { floor: input.floor || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {})
      },
      include: planInclude
    });
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/plans/:id/markers", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftPlanMarkerSchema.parse(req.body);
    const plan = await prisma.shiftPlan.findUnique({ where: { id: req.params.id } });
    if (!plan) return res.status(404).json({ message: "Plan introuvable" });
    const marker = await prisma.shiftPlanMarker.create({
      data: { ...input, notes: input.notes || null, planId: plan.id }
    });
    return res.status(201).json(marker);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/plans/markers/:id", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftPlanMarkerSchema.partial().parse(req.body);
    const marker = await prisma.shiftPlanMarker.findUnique({ where: { id: req.params.id } });
    if (!marker) return res.status(404).json({ message: "Repère introuvable" });
    const updated = await prisma.shiftPlanMarker.update({
      where: { id: marker.id },
      data: {
        ...input,
        ...(input.notes !== undefined ? { notes: input.notes || null } : {})
      }
    });
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.delete("/plans/markers/:id", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const marker = await prisma.shiftPlanMarker.findUnique({ where: { id: req.params.id } });
    if (!marker) return res.status(404).json({ message: "Repère introuvable" });
    await prisma.shiftPlanMarker.delete({ where: { id: marker.id } });
    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/plans/:id/round-schedules", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftPlanRoundScheduleSchema.parse(req.body);
    const plan = await prisma.shiftPlan.findUnique({ where: { id: req.params.id } });
    if (!plan) return res.status(404).json({ message: "Plan introuvable" });
    const schedule = await prisma.shiftPlanRoundSchedule.create({
      data: {
        planId: plan.id,
        title: input.title,
        description: input.description || null,
        everyMinutes: input.everyMinutes,
        startOffsetMinutes: input.startOffsetMinutes,
        endOffsetMinutes: input.endOffsetMinutes || null,
        checkpointMarkerIds: input.checkpointMarkerIds,
        defaultAssigneeRole: input.defaultAssigneeRole || null,
        active: input.active
      }
    });
    return res.status(201).json(schedule);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/shifts/:id/plan", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = z.object({ planId: z.string().nullable().optional() }).parse(req.body);
    if (req.user!.role === Role.SUPERVISOR && !(await isShiftManager(req.params.id, req.user!))) {
      return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    }
    const shift = await prisma.workShift.findUnique({ where: { id: req.params.id } });
    if (!shift) return res.status(404).json({ message: "Quart introuvable" });
    const updated = await prisma.workShift.update({ where: { id: shift.id }, data: { planId: input.planId || null }, include: includeShiftDetails });
    return res.json(enrichShift(updated, req.user!.id, req.user!.role));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/plans/round-schedules/:id", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = shiftPlanRoundScheduleSchema.partial().parse(req.body);
    const schedule = await prisma.shiftPlanRoundSchedule.findUnique({ where: { id: req.params.id } });
    if (!schedule) return res.status(404).json({ message: "Ronde introuvable" });
    const updated = await prisma.shiftPlanRoundSchedule.update({
      where: { id: schedule.id },
      data: {
        ...input,
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.endOffsetMinutes !== undefined ? { endOffsetMinutes: input.endOffsetMinutes || null } : {}),
        ...(input.defaultAssigneeRole !== undefined ? { defaultAssigneeRole: input.defaultAssigneeRole || null } : {})
      }
    });
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.delete("/plans/round-schedules/:id", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const schedule = await prisma.shiftPlanRoundSchedule.findUnique({ where: { id: req.params.id } });
    if (!schedule) return res.status(404).json({ message: "Ronde introuvable" });
    await prisma.shiftPlanRoundSchedule.delete({ where: { id: schedule.id } });
    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shifts/:id/plan-rounds/generate", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    if (!(await isShiftManager(req.params.id, req.user!))) return res.status(403).json({ message: "Vous ne coordonnez pas ce quart" });
    const input = z.object({ scheduleId: z.string().optional().nullable() }).parse(req.body || {});
    const shift = await prisma.workShift.findUnique({
      where: { id: req.params.id },
      include: {
        plan: { include: { markers: true, roundSchedules: { where: { active: true } } } },
        members: { where: { status: "ACTIVE" }, include: { user: { select: { id: true, name: true, email: true, role: true } } } }
      }
    });
    if (!shift?.plan) return res.status(404).json({ message: "Plan introuvable pour ce quart" });
    const activeSchedules = input.scheduleId ? shift.plan.roundSchedules.filter((schedule) => schedule.id === input.scheduleId) : shift.plan.roundSchedules;
    if (!activeSchedules.length) return res.status(404).json({ message: "Aucune ronde récurrente trouvée" });
    const markerById = new Map(shift.plan.markers.map((marker) => [marker.id, marker]));
    const created = await prisma.$transaction(async (tx) => {
      const tasks: Array<{ id: string }> = [];
      for (const schedule of activeSchedules) {
        const assignee = pickRoundAssignee(shift.members, schedule.defaultAssigneeRole);
        if (!assignee) throw httpError(`Aucun membre disponible pour ${schedule.title}`, 409);
        const start = new Date(shift.scheduledStart.getTime() + schedule.startOffsetMinutes * 60000);
        const end = schedule.endOffsetMinutes
          ? new Date(Math.min(shift.scheduledStart.getTime() + schedule.endOffsetMinutes * 60000, shift.scheduledEnd.getTime()))
          : shift.scheduledEnd;
        if (end < start) {
          throw httpError(`La fin de ${schedule.title} doit être après son début`, 400);
        }
        const stepMs = schedule.everyMinutes * 60000;
        const occurrences: Date[] = [];
        for (let current = start.getTime(); current <= end.getTime(); current += stepMs) {
          occurrences.push(new Date(current));
        }
        const markers = schedule.checkpointMarkerIds.map((id) => markerById.get(id)?.label || id);
        for (let index = 0; index < occurrences.length; index += 1) {
          const dueAt = occurrences[index];
          const exists = await tx.shiftTask.findFirst({
            where: { shiftId: shift.id, planScheduleId: schedule.id, dueAt }
          });
          if (exists) continue;
          tasks.push(await tx.shiftTask.create({
            data: {
              title: roundTaskTitle(schedule.title, index, occurrences.length),
              description: roundTaskDescription(schedule, markers, shift.title),
              dueAt,
              priority: "LOW",
              kind: "RONDE",
              status: "TODO",
              shiftId: shift.id,
              assignedToId: assignee.id,
              createdById: req.user!.id,
              planScheduleId: schedule.id,
              planCheckpointMarkerIds: schedule.checkpointMarkerIds
            }
          }));
        }
      }
      return tasks;
    });
    const refreshed = await prisma.workShift.findUniqueOrThrow({ where: { id: shift.id }, include: includeShiftDetails });
    return res.json({ created: created.length, shift: enrichShift(refreshed, req.user!.id, req.user!.role) });
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.get("/shift-reports", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const filters = reportFilterSchema.parse(req.query);
    const reportTo = filters.to ? new Date(filters.to.getTime() + 86400000 - 1) : undefined;
    const reports = await prisma.shiftReport.findMany({
      where: {
        ...(filters.from || reportTo ? { createdAt: { ...(filters.from ? { gte: filters.from } : {}), ...(reportTo ? { lte: reportTo } : {}) } } : {}),
        ...(filters.type ? { type: filters.type as Prisma.EnumReportTypeFilter["equals"] } : {}),
        ...(filters.agentId ? { authorId: filters.agentId } : {}),
        ...(filters.shiftId ? { shiftId: filters.shiftId } : {}),
        ...(filters.search ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            { content: { contains: filters.search, mode: "insensitive" } },
            { shift: { title: { contains: filters.search, mode: "insensitive" } } }
          ]
        } : {})
      },
      include: {
        author: { select: { id: true, name: true, email: true, role: true } },
        shift: { include: { agent: { select: { id: true, name: true, email: true, role: true } } } }
      },
      orderBy: { createdAt: "desc" }
    });
    return res.json(reports);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/shift-reports", async (req, res, next) => {
  try {
    const input = shiftReportSchema.parse(req.body);
    const shift = await assertShiftAccess(input.shiftId, req.user);
    const membership = await prisma.shiftMembership.findFirst({ where: { shiftId: input.shiftId, userId: req.user!.id, status: "ACTIVE" } });
    if (!shift) return res.status(404).json({ message: "Quart introuvable" });
    const managerCanWrite = canViewAll(req.user!.role) && shift.status !== "COMPLETED" && shift.status !== "CANCELLED";
    if (!managerCanWrite && (shift.status !== "ACTIVE" || membership?.clockStatus !== "CLOCKED_IN")) {
      return res.status(400).json({ message: "Vous devez être pointé dans ce quart pour rédiger un rapport" });
    }
    const report = await prisma.shiftReport.create({ data: { ...input, authorId: req.user!.id } });
    return res.status(201).json(report);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/shift-reports/:id", async (req, res, next) => {
  try {
    const input = shiftReportUpdateSchema.parse(req.body);
    const report = await prisma.shiftReport.findUnique({ where: { id: req.params.id }, include: { shift: true } });
    const membership = report ? await prisma.shiftMembership.findFirst({ where: { shiftId: report.shiftId, userId: req.user!.id, status: "ACTIVE" } }) : null;
    if (!report || report.authorId !== req.user!.id) {
      return res.status(404).json({ message: "Rapport introuvable" });
    }
    const managerCanWrite = canViewAll(req.user!.role) && report.shift.status !== "COMPLETED" && report.shift.status !== "CANCELLED";
    if (!managerCanWrite && (report.shift.status !== "ACTIVE" || membership?.clockStatus !== "CLOCKED_IN")) {
      return res.status(400).json({ message: "Ce rapport est maintenant verrouillé" });
    }
    const updated = await prisma.shiftReport.update({ where: { id: report.id }, data: input });
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
});

function complaintReadScope(user: NonNullable<Express.Request["user"]>): Prisma.ComplaintWhereInput {
  if (user.role === Role.ADMIN) return { OR: [{ agentId: user.id }, { targetUserId: { not: user.id } }] };
  if (user.role === Role.SUPERVISOR) return { OR: [{ agentId: user.id }, { scope: "STANDARD", targetUserId: { not: user.id } }] };
  return { agentId: user.id };
}

async function canManageComplaint(id: string, user: NonNullable<Express.Request["user"]>) {
  const complaint = await prisma.complaint.findUnique({ where: { id } });
  if (!complaint || complaint.targetUserId === user.id) return null;
  if (user.role === Role.ADMIN) return complaint;
  if (user.role === Role.SUPERVISOR && complaint.scope === "STANDARD") return complaint;
  return null;
}

shiftsRouter.get("/complaints", async (req, res, next) => {
  try {
    const filters = complaintFilterSchema.parse(req.query);
    const complaintTo = filters.to ? new Date(filters.to.getTime() + 86400000 - 1) : undefined;
    const complaints = await prisma.complaint.findMany({
      where: {
        AND: [
          complaintReadScope(req.user!),
          ...(filters.search ? [{ OR: [
            { subject: { contains: filters.search, mode: "insensitive" as const } },
            { complainant: { contains: filters.search, mode: "insensitive" as const } },
            { details: { contains: filters.search, mode: "insensitive" as const } },
            { targetUser: { name: { contains: filters.search, mode: "insensitive" as const } } }
          ] }] : [])
        ],
        ...(filters.from || complaintTo
          ? {
              createdAt: {
                ...(filters.from ? { gte: filters.from } : {}),
                ...(complaintTo ? { lte: complaintTo } : {})
              }
            }
          : {}),
        ...(filters.status ? { status: filters.status as Prisma.EnumComplaintStatusFilter["equals"] } : {}),
        ...(filters.riskLevel ? { riskLevel: filters.riskLevel } : {}),
        ...(filters.agentId ? { agentId: filters.agentId } : {}),
        ...(filters.assignedToId ? { assignedToId: filters.assignedToId } : {}),
        ...(filters.site ? { shift: { site: { contains: filters.site, mode: "insensitive" } } } : {}),
      },
      include: complaintInclude
    });
    const riskOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    complaints.sort((a, b) => riskOrder[a.riskLevel] - riskOrder[b.riskLevel] || a.createdAt.getTime() - b.createdAt.getTime());
    return res.json(complaints);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/complaints", async (req, res, next) => {
  try {
    const input = complaintSchema.parse(req.body);
    if (input.targetUserId === req.user!.id) return res.status(400).json({ message: "Vous ne pouvez pas déposer une plainte contre vous-même" });
    const target = await prisma.user.findFirst({ where: { id: input.targetUserId, isActive: true } });
    if (!target) return res.status(400).json({ message: "La personne visée doit avoir un compte actif" });
    const scope = target.role === Role.SUPERVISOR || target.role === Role.ADMIN ? "ADMIN_ONLY" : "STANDARD";
    if (target.role === Role.ADMIN) {
      const eligibleAdmins = await prisma.user.count({ where: { role: Role.ADMIN, isActive: true, id: { not: target.id } } });
      if (!eligibleAdmins) return res.status(409).json({ message: "Aucun autre administrateur ne peut traiter cette plainte" });
    }
    const complaint = await prisma.complaint.create({
      data: {
        ...input,
        scope,
        agentId: req.user!.id,
        actions: { create: { type: "CREATED", actorId: req.user!.id, note: "Plainte enregistrée" } }
      },
      include: complaintInclude
    });
    return res.status(201).json(complaint);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/complaints/:id/suspend-account", requireRole([Role.ADMIN]), async (req, res, next) => {
  try {
    const input = complaintSuspendSchema.parse(req.body);
    const existing = await prisma.complaint.findUnique({ where: { id: req.params.id }, include: { targetUser: true } });
    if (!existing || !(await canManageComplaint(req.params.id, req.user!))) return res.status(404).json({ message: "Plainte introuvable" });
    const targetUser = existing.targetUser;
    if (!targetUser) return res.status(400).json({ message: "Aucune personne visée n'est liée à cette plainte" });
    if (targetUser.id === req.user!.id) return res.status(400).json({ message: "Vous ne pouvez pas suspendre votre propre compte" });
    if (!targetUser.isActive) return res.status(400).json({ message: "Ce compte est déjà suspendu" });
    if (targetUser.role === Role.ADMIN) {
      const activeAdmins = await prisma.user.count({ where: { role: Role.ADMIN, isActive: true } });
      if (activeAdmins <= 1) return res.status(409).json({ message: "Un seul administrateur actif doit rester en place" });
    }
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: {
          isActive: false,
          suspendedAt: new Date(),
          suspendedUntil: input.until || null,
          suspensionReason: input.reason
        }
      });
      await tx.complaintAction.create({
        data: {
          complaintId: existing.id,
          actorId: req.user!.id,
          type: "NOTE",
          note: `Compte suspendu: ${targetUser.name}${input.until ? ` jusqu'au ${input.until.toLocaleString("fr-CA")}` : " jusqu'à nouvel ordre"}${input.reason ? ` | Raison: ${input.reason}` : ""}`
        }
      });
    });
    console.info("suspension_applied", {
      complaintId: existing.id,
      targetUserId: targetUser.id,
      targetUserEmail: targetUser.email,
      until: input.until?.toISOString() || null,
      reason: input.reason,
      actorId: req.user!.id
    });
    return res.json(await prisma.complaint.findUniqueOrThrow({ where: { id: existing.id }, include: complaintInclude }));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.patch("/complaints/:id", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = complaintManageSchema.parse(req.body);
    let assigneeName = "";
    const existing = await canManageComplaint(req.params.id, req.user!);
    if (!existing) return res.status(404).json({ message: "Plainte introuvable" });
    if (input.assignedToId) {
      const assignee = await prisma.user.findFirst({
        where: { id: input.assignedToId, isActive: true, role: existing.scope === "ADMIN_ONLY" ? Role.ADMIN : { in: [Role.SUPERVISOR, Role.ADMIN] } }
      });
      if (!assignee || assignee.id === existing.targetUserId) return res.status(400).json({ message: "Responsable non admissible" });
      assigneeName = assignee.name;
    }
    const assignmentChanged = input.assignedToId !== undefined && input.assignedToId !== existing.assignedToId;
    await prisma.$transaction(async (tx) => {
      await tx.complaint.update({
        where: { id: existing.id },
        data: {
          ...input,
          ...(input.riskLevel ? { triagedAt: new Date() } : {}),
          ...(assignmentChanged ? { assignedAt: input.assignedToId ? new Date() : null } : {})
        }
      });
      if (assignmentChanged) {
        await tx.complaintAction.create({
          data: { complaintId: existing.id, actorId: req.user!.id, type: "ASSIGNED", note: input.assignedToId ? `Assignée à ${assigneeName}` : "Assignation retirée" }
        });
      }
      if (input.riskLevel) await tx.complaintAction.create({ data: { complaintId: existing.id, actorId: req.user!.id, type: "NOTE", note: `Triage: priorité ${input.riskLevel}` } });
    });
    const complaint = await prisma.complaint.findUniqueOrThrow({ where: { id: existing.id }, include: complaintInclude });
    return res.json(complaint);
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/complaints/:id/take", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const existing = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    const manageable = await canManageComplaint(req.params.id, req.user!);
    if (!existing || !manageable) return res.status(404).json({ message: "Plainte introuvable" });
    if (existing.status === "RESOLVED") return res.status(400).json({ message: "Réouvrez la plainte avant de la prendre en charge" });
    const now = new Date();
    await prisma.$transaction([
      prisma.complaint.update({ where: { id: existing.id }, data: { assignedToId: req.user!.id, assignedAt: now, takenAt: existing.takenAt ?? now, status: "REVIEWING" } }),
      prisma.complaintAction.create({ data: { complaintId: existing.id, actorId: req.user!.id, type: "TAKEN", note: "Plainte prise en charge" } })
    ]);
    return res.json(await prisma.complaint.findUniqueOrThrow({ where: { id: existing.id }, include: complaintInclude }));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/complaints/:id/actions", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = complaintActionSchema.parse(req.body);
    const existing = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!existing || !(await canManageComplaint(req.params.id, req.user!))) return res.status(404).json({ message: "Plainte introuvable" });
    await prisma.complaintAction.create({ data: { complaintId: existing.id, actorId: req.user!.id, type: "NOTE", note: input.note } });
    return res.json(await prisma.complaint.findUniqueOrThrow({ where: { id: existing.id }, include: complaintInclude }));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/complaints/:id/resolve", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = complaintActionSchema.parse(req.body);
    const existing = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!existing || !(await canManageComplaint(req.params.id, req.user!))) return res.status(404).json({ message: "Plainte introuvable" });
    const now = new Date();
    await prisma.$transaction([
      prisma.complaint.update({ where: { id: existing.id }, data: { status: "RESOLVED", resolvedAt: now, takenAt: existing.takenAt ?? now, assignedToId: existing.assignedToId ?? req.user!.id, assignedAt: existing.assignedAt ?? now } }),
      prisma.complaintAction.create({ data: { complaintId: existing.id, actorId: req.user!.id, type: "RESOLVED", note: input.note } })
    ]);
    return res.json(await prisma.complaint.findUniqueOrThrow({ where: { id: existing.id }, include: complaintInclude }));
  } catch (error) {
    return next(error);
  }
});

shiftsRouter.post("/complaints/:id/reopen", requireRole([Role.SUPERVISOR, Role.ADMIN]), async (req, res, next) => {
  try {
    const input = complaintActionSchema.parse(req.body);
    const existing = await prisma.complaint.findUnique({ where: { id: req.params.id } });
    if (!existing || !(await canManageComplaint(req.params.id, req.user!))) return res.status(404).json({ message: "Plainte introuvable" });
    await prisma.$transaction([
      prisma.complaint.update({ where: { id: existing.id }, data: { status: "OPEN", resolvedAt: null } }),
      prisma.complaintAction.create({ data: { complaintId: existing.id, actorId: req.user!.id, type: "REOPENED", note: input.note } })
    ]);
    return res.json(await prisma.complaint.findUniqueOrThrow({ where: { id: existing.id }, include: complaintInclude }));
  } catch (error) {
    return next(error);
  }
});

import { Router } from "express";
import { Role, type Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { canViewAll, requireAuth, requireRole } from "../middleware/auth.js";
import {
  accessLogSchema,
  filterSchema,
  incidentSchema,
  observationSchema,
  patrolSchema
} from "../lib/validation.js";

export const recordsRouter = Router();

const includeAgent = {
  agent: { select: { id: true, name: true, email: true, role: true } },
  shift: { select: { id: true, title: true, site: true, zone: true } }
};

const includeShiftGuard = {
  shift: { select: { id: true, status: true } }
} as const;

async function canUseShift(shiftId: string | null | undefined, user: Express.Request["user"]) {
  if (!shiftId) return false;
  const shift = await prisma.workShift.findUnique({ where: { id: shiftId } });
  if (!shift) return false;
  const membership = await prisma.shiftMembership.findFirst({ where: { shiftId, userId: user!.id, status: "ACTIVE" } });
  if (user!.role === Role.ADMIN || user!.role === Role.SUPERVISOR) return shift.status !== "COMPLETED" && shift.status !== "CANCELLED";
  return Boolean(membership && shift.status !== "COMPLETED" && shift.status !== "CANCELLED");
}

function dateRange(field: string, from?: Date, to?: Date) {
  if (!from && !to) return {};
  return {
    [field]: {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {})
    }
  };
}

function agentScope(user: Express.Request["user"], requestedAgentId?: string) {
  if (!user) return {};
  if (canViewAll(user.role)) {
    return requestedAgentId ? { agentId: requestedAgentId } : {};
  }
  return { agentId: user.id };
}

function canEditOwnShiftRecord(
  record: { agentId: string; shiftId: string | null; shift: { status: string } | null },
  user: NonNullable<Express.Request["user"]>
) {
  return Boolean(record.shiftId && record.agentId === user.id && record.shift);
}

recordsRouter.use(requireAuth);

recordsRouter.get("/incidents", async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const where: Prisma.IncidentWhereInput = {
      ...agentScope(req.user, filters.agentId),
      ...dateRange("occurredAt", filters.from, filters.to),
      ...(filters.riskLevel ? { riskLevel: filters.riskLevel } : {}),
      ...(filters.type ? { type: { contains: filters.type, mode: "insensitive" } } : {})
      ,...(filters.shiftId ? { shiftId: filters.shiftId } : {})
    };
    const data = await prisma.incident.findMany({ where, include: includeAgent, orderBy: { occurredAt: "desc" } });
    return res.json(data);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.post("/incidents", async (req, res, next) => {
  try {
    const input = incidentSchema.parse(req.body);
    if (!(await canUseShift(input.shiftId, req.user))) return res.status(400).json({ message: "Vous devez être pointé dans ce quart pour effectuer une saisie" });
    const record = await prisma.incident.create({
      data: { ...input, agentId: req.user!.id },
      include: includeAgent
    });
    return res.status(201).json(record);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.patch("/incidents/:id", async (req, res, next) => {
  try {
    const input = incidentSchema.partial().parse(req.body);
    const existing = await prisma.incident.findUnique({ where: { id: req.params.id }, include: includeShiftGuard });
    if (!existing) return res.status(404).json({ message: "Saisie introuvable" });
    if (!canEditOwnShiftRecord(existing, req.user!) || !(await canUseShift(existing.shiftId, req.user))) {
      return res.status(404).json({ message: "Saisie introuvable" });
    }
    const { shiftId, ...rest } = input;
    const record = await prisma.incident.update({ where: { id: req.params.id }, data: rest, include: includeAgent });
    if (existing.departureMembershipId && input.status === "CLOSED") {
      await prisma.shiftMembership.update({ where: { id: existing.departureMembershipId }, data: { departureReviewNeeded: false } });
    }
    return res.json(record);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.get("/patrols", async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const where: Prisma.PatrolWhereInput = {
      ...agentScope(req.user, filters.agentId),
      ...dateRange("startedAt", filters.from, filters.to),
      ...(filters.riskLevel ? { riskLevel: filters.riskLevel } : {}),
      ...(filters.type ? { site: { contains: filters.type, mode: "insensitive" } } : {})
      ,...(filters.shiftId ? { shiftId: filters.shiftId } : {})
    };
    const data = await prisma.patrol.findMany({ where, include: includeAgent, orderBy: { startedAt: "desc" } });
    return res.json(data);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.post("/patrols", async (req, res, next) => {
  try {
    const input = patrolSchema.parse(req.body);
    if (!(await canUseShift(input.shiftId, req.user))) return res.status(400).json({ message: "Vous devez être pointé dans ce quart pour effectuer une saisie" });
    const record = await prisma.patrol.create({
      data: { ...input, agentId: req.user!.id },
      include: includeAgent
    });
    return res.status(201).json(record);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.patch("/patrols/:id", async (req, res, next) => {
  try {
    const input = patrolSchema.partial().parse(req.body);
    const existing = await prisma.patrol.findUnique({ where: { id: req.params.id }, include: includeShiftGuard });
    if (!existing) return res.status(404).json({ message: "Saisie introuvable" });
    if (!canEditOwnShiftRecord(existing, req.user!) || !(await canUseShift(existing.shiftId, req.user))) {
      return res.status(404).json({ message: "Saisie introuvable" });
    }
    const { shiftId, ...rest } = input;
    const record = await prisma.patrol.update({ where: { id: req.params.id }, data: rest, include: includeAgent });
    return res.json(record);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.get("/access-logs", async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const where: Prisma.AccessLogWhereInput = {
      ...agentScope(req.user, filters.agentId),
      ...dateRange("enteredAt", filters.from, filters.to),
      ...(filters.riskLevel ? { riskLevel: filters.riskLevel } : {}),
      ...(filters.type ? { zone: { contains: filters.type, mode: "insensitive" } } : {})
      ,...(filters.shiftId ? { shiftId: filters.shiftId } : {})
    };
    const data = await prisma.accessLog.findMany({ where, include: includeAgent, orderBy: { enteredAt: "desc" } });
    return res.json(data);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.post("/access-logs", async (req, res, next) => {
  try {
    const input = accessLogSchema.parse(req.body);
    if (!(await canUseShift(input.shiftId, req.user))) return res.status(400).json({ message: "Vous devez être pointé dans ce quart pour effectuer une saisie" });
    const record = await prisma.accessLog.create({
      data: { ...input, agentId: req.user!.id },
      include: includeAgent
    });
    return res.status(201).json(record);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.patch("/access-logs/:id", async (req, res, next) => {
  try {
    const input = accessLogSchema.partial().parse(req.body);
    const existing = await prisma.accessLog.findUnique({ where: { id: req.params.id }, include: includeShiftGuard });
    if (!existing) return res.status(404).json({ message: "Saisie introuvable" });
    if (!canEditOwnShiftRecord(existing, req.user!) || !(await canUseShift(existing.shiftId, req.user))) {
      return res.status(404).json({ message: "Saisie introuvable" });
    }
    const { shiftId, ...rest } = input;
    const record = await prisma.accessLog.update({ where: { id: req.params.id }, data: rest, include: includeAgent });
    return res.json(record);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.get("/observations", async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const where: Prisma.ObservationWhereInput = {
      ...agentScope(req.user, filters.agentId),
      ...dateRange("observedAt", filters.from, filters.to),
      ...(filters.riskLevel ? { riskLevel: filters.riskLevel } : {}),
      ...(filters.type ? { category: { contains: filters.type, mode: "insensitive" } } : {})
      ,...(filters.shiftId ? { shiftId: filters.shiftId } : {})
    };
    const data = await prisma.observation.findMany({ where, include: includeAgent, orderBy: { observedAt: "desc" } });
    return res.json(data);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.post("/observations", async (req, res, next) => {
  try {
    const input = observationSchema.parse(req.body);
    if (!(await canUseShift(input.shiftId, req.user))) return res.status(400).json({ message: "Vous devez être pointé dans ce quart pour effectuer une saisie" });
    const record = await prisma.observation.create({
      data: { ...input, agentId: req.user!.id },
      include: includeAgent
    });
    return res.status(201).json(record);
  } catch (error) {
    return next(error);
  }
});

recordsRouter.patch("/observations/:id", async (req, res, next) => {
  try {
    const input = observationSchema.partial().parse(req.body);
    const existing = await prisma.observation.findUnique({ where: { id: req.params.id }, include: includeShiftGuard });
    if (!existing) return res.status(404).json({ message: "Saisie introuvable" });
    if (!canEditOwnShiftRecord(existing, req.user!) || !(await canUseShift(existing.shiftId, req.user))) {
      return res.status(404).json({ message: "Saisie introuvable" });
    }
    const { shiftId, ...rest } = input;
    const record = await prisma.observation.update({ where: { id: req.params.id }, data: rest, include: includeAgent });
    return res.json(record);
  } catch (error) {
    return next(error);
  }
});

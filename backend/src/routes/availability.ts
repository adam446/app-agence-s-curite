import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { canViewAll, requireAuth } from "../middleware/auth.js";
import { availabilitySchema, availabilityUpdateSchema, filterSchema } from "../lib/validation.js";

export const availabilityRouter = Router();

const availabilityInclude = {
  user: { select: { id: true, name: true, email: true, role: true, isActive: true } }
} satisfies Prisma.AvailabilityInclude;

type AvailabilityRule = Prisma.AvailabilityGetPayload<{ include: typeof availabilityInclude }>;
type AvailabilityOccurrence = AvailabilityRule & {
  ruleId: string;
  occurrenceDate: string;
  weekdays: number[];
};

function accessScope(user: Express.Request["user"], requestedUserId?: string) {
  if (canViewAll(user!.role)) return requestedUserId ? { userId: requestedUserId } : {};
  return { userId: user!.id };
}

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function endOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

function startOfWeek(date: Date) {
  const copy = startOfDay(date);
  const diff = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - diff);
  return copy;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function weeksBetween(a: Date, b: Date) {
  return Math.floor((startOfWeek(b).getTime() - startOfWeek(a).getTime()) / 604800000);
}

function toAvailabilityWeekday(date: Date) {
  return (date.getDay() + 6) % 7;
}

function toOccurrence(rule: AvailabilityRule, occurrenceDate: Date): AvailabilityOccurrence {
  return {
    ...rule,
    id: `${rule.id}:${occurrenceDate.toISOString().slice(0, 10)}`,
    ruleId: rule.id,
    occurrenceDate: occurrenceDate.toISOString(),
    weekdays: rule.weekdays
  };
}

function expandAvailability(rule: AvailabilityRule, from: Date, to: Date) {
  const slots: AvailabilityOccurrence[] = [];
  const rangeStart = startOfDay(from);
  const rangeEnd = endOfDay(to);

  if (rule.mode === "CUSTOM") {
    if (rule.date) {
      const date = startOfDay(rule.date);
      if (date >= rangeStart && date <= rangeEnd) {
        slots.push(toOccurrence(rule, date));
      }
    }
    return slots;
  }

  const recurringStart = rule.startDate ? startOfDay(rule.startDate) : rangeStart;
  const recurringEnd = rule.until ? endOfDay(rule.until) : rangeEnd;
  const cursorStart = recurringStart > rangeStart ? recurringStart : rangeStart;
  const cursorEnd = recurringEnd < rangeEnd ? recurringEnd : rangeEnd;

  for (let day = cursorStart; day <= cursorEnd; day = addDays(day, 1)) {
    const weekday = toAvailabilityWeekday(day);
    if (!rule.weekdays.includes(weekday)) continue;
    if (rule.frequencyWeeks > 1 && rule.startDate) {
      if (weeksBetween(rule.startDate, day) % rule.frequencyWeeks !== 0) continue;
    }
    slots.push(toOccurrence(rule, day));
  }

  return slots;
}

availabilityRouter.use(requireAuth);

availabilityRouter.get("/availability", async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const from = filters.from ?? startOfDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const to = filters.to ?? endOfDay(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0));
    const where: Prisma.AvailabilityWhereInput = {
      ...accessScope(req.user, filters.agentId)
    };
    const rules = await prisma.availability.findMany({ where, include: availabilityInclude, orderBy: [{ createdAt: "desc" }] });
    const slots = rules.flatMap((rule) => expandAvailability(rule, from, to)).sort((a, b) => {
      const dateCompare = a.occurrenceDate.localeCompare(b.occurrenceDate);
      if (dateCompare !== 0) return dateCompare;
      return a.startTime.localeCompare(b.startTime);
    });
    return res.json(slots);
  } catch (error) {
    return next(error);
  }
});

availabilityRouter.post("/availability", async (req, res, next) => {
  try {
    const input = availabilitySchema.parse(req.body);
    const isSupervisor = canViewAll(req.user!.role);
    const targetUserId = isSupervisor ? input.userId || req.user!.id : req.user!.id;
    const { userId, ...rest } = input;
    const slot = await prisma.availability.create({
      data: {
        ...rest,
        userId: targetUserId
      },
      include: availabilityInclude
    });
    return res.status(201).json(slot);
  } catch (error) {
    return next(error);
  }
});

availabilityRouter.patch("/availability/:id", async (req, res, next) => {
  try {
    const existing = await prisma.availability.findUnique({ where: { id: req.params.id } });
    if (!existing || (!canViewAll(req.user!.role) && existing.userId !== req.user!.id)) {
      return res.status(404).json({ message: "Disponibilité introuvable" });
    }

    const input = availabilityUpdateSchema.parse(req.body);
    const isSupervisor = canViewAll(req.user!.role);
    const { userId, ...rest } = input;
    const data: Prisma.AvailabilityUpdateInput = { ...rest };
    if (isSupervisor && userId) {
      data.user = { connect: { id: userId } };
    }

    const slot = await prisma.availability.update({ where: { id: req.params.id }, data, include: availabilityInclude });
    return res.json(slot);
  } catch (error) {
    return next(error);
  }
});

availabilityRouter.delete("/availability/:id", async (req, res, next) => {
  try {
    const existing = await prisma.availability.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.userId !== req.user!.id) {
      return res.status(404).json({ message: "Disponibilité introuvable" });
    }
    await prisma.availability.delete({ where: { id: req.params.id } });
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

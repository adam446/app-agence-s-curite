import { Router } from "express";
import { Role } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { userCreateSchema, userUpdateSchema } from "../lib/validation.js";
import { issuePasswordReset } from "../lib/passwordReset.js";

export const usersRouter = Router();

usersRouter.get("/directory", requireAuth, async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true, isActive: true }
    });
    return res.json(users);
  } catch (error) {
    return next(error);
  }
});

usersRouter.get("/", requireAuth, requireRole([Role.SUPERVISOR, Role.ADMIN]), async (_req, res, next) => {
  try {
    await reactivateExpiredSuspensions();
    const users = await prisma.user.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, role: true, isActive: true, suspendedAt: true, suspendedUntil: true, suspensionReason: true, passwordSetAt: true, createdAt: true }
    });
    return res.json(users);
  } catch (error) {
    return next(error);
  }
});

usersRouter.post("/", requireAuth, requireRole([Role.ADMIN]), async (req, res, next) => {
  try {
    const input = userCreateSchema.parse(req.body);
    const user = await prisma.user.create({
      data: { ...input, email: input.email.toLowerCase(), passwordHash: null },
      select: { id: true, name: true, email: true, role: true, isActive: true, suspendedAt: true, suspendedUntil: true, suspensionReason: true, passwordSetAt: true, createdAt: true }
    });
    await issuePasswordReset(user);
    return res.status(201).json(user);
  } catch (error) {
    return next(error);
  }
});

usersRouter.patch("/:id", requireAuth, requireRole([Role.ADMIN]), async (req, res, next) => {
  try {
    const input = userUpdateSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Compte introuvable" });
    if (req.user!.id === existing.id && input.isActive === false) {
      return res.status(400).json({ message: "Vous ne pouvez pas désactiver votre propre compte" });
    }
    const removesAdmin = existing.role === Role.ADMIN && (input.role !== undefined && input.role !== Role.ADMIN || input.isActive === false);
    if (removesAdmin) {
      const activeAdmins = await prisma.user.count({ where: { role: Role.ADMIN, isActive: true } });
      if (activeAdmins <= 1) return res.status(400).json({ message: "Le dernier administrateur actif doit être conservé" });
    }
    const user = await prisma.$transaction(async (tx) => {
      const isBeingDisabled = input.isActive === false;
      const isBeingEnabled = input.isActive === true;
      const updated = await tx.user.update({
        where: { id: existing.id },
        data: {
          ...input,
          ...(input.email ? { email: input.email.toLowerCase() } : {}),
          ...(isBeingDisabled ? { suspendedAt: new Date(), suspendedUntil: null, suspensionReason: "Désactivation administrateur" } : {}),
          ...(isBeingEnabled ? { suspendedAt: null, suspendedUntil: null, suspensionReason: null } : {})
        },
        select: { id: true, name: true, email: true, role: true, isActive: true, suspendedAt: true, suspendedUntil: true, suspensionReason: true, passwordSetAt: true, createdAt: true }
      });
      if (updated.role === Role.SUPERVISOR || updated.role === Role.ADMIN) {
        await tx.complaint.updateMany({ where: { targetUserId: updated.id, status: { not: "RESOLVED" } }, data: { scope: "ADMIN_ONLY" } });
      }
      return updated;
    });
    return res.json(user);
  } catch (error) {
    return next(error);
  }
});

usersRouter.post("/:id/password-reset", requireAuth, requireRole([Role.ADMIN]), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user?.isActive) return res.status(404).json({ message: "Compte actif introuvable" });
    await issuePasswordReset(user);
    return res.json({ message: "Courriel envoyé" });
  } catch (error) {
    return next(error);
  }
});

async function reactivateExpiredSuspensions() {
  const expired = await prisma.user.findMany({
    where: {
      isActive: false,
      suspendedUntil: { not: null, lte: new Date() }
    },
    select: { id: true, email: true, suspendedUntil: true }
  });
  if (!expired.length) return;
  await prisma.user.updateMany({
    where: {
      isActive: false,
      suspendedUntil: { not: null, lte: new Date() }
    },
    data: {
      isActive: true,
      suspendedAt: null,
      suspendedUntil: null,
      suspensionReason: null
    }
  });
  console.info("suspensions_reactivated", expired.map((user) => ({ userId: user.id, email: user.email, suspendedUntil: user.suspendedUntil?.toISOString() || null })));
}

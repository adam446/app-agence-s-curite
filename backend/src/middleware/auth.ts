import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { verifyToken, type SessionUser } from "../lib/auth.js";
import { prisma } from "../lib/prisma.js";

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Authentification requise" });
  }

  try {
    const session = verifyToken(token);
    const user = await prisma.user.findUnique({ where: { id: session.id } });
    if (!user) {
      return res.status(401).json({ message: "Session invalide ou expirée" });
    }
    const activeUser = await reactivateIfSuspensionExpired(user);
    if (!activeUser.isActive) {
      return res.status(401).json({ message: "Compte suspendu" });
    }
    req.user = { id: activeUser.id, name: activeUser.name, email: activeUser.email, role: activeUser.role, isActive: activeUser.isActive };
    return next();
  } catch {
    return res.status(401).json({ message: "Session invalide ou expirée" });
  }
}

async function reactivateIfSuspensionExpired(user: NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>) {
  if (user.isActive) return user;
  if (!user.suspendedUntil || user.suspendedUntil > new Date()) return user;
  return prisma.user.update({
    where: { id: user.id },
    data: {
      isActive: true,
      suspendedAt: null,
      suspendedUntil: null,
      suspensionReason: null
    }
  });
}

export function requireRole(roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Accès refusé" });
    }
    return next();
  };
}

export function canViewAll(role: Role) {
  return role === "SUPERVISOR" || role === "ADMIN";
}

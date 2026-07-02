import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { forgotPasswordSchema, loginSchema, resetPasswordSchema } from "../lib/validation.js";
import { hashPassword, publicUser, signToken, verifyPassword } from "../lib/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { hashResetToken, issuePasswordReset } from "../lib/passwordReset.js";

export const authRouter = Router();

authRouter.post("/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email } });

    if (!user) {
      return res.status(401).json({ message: "Identifiants invalides" });
    }
    const activeUser = await reactivateIfSuspensionExpired(user);
    if (!activeUser.isActive) {
      return res.status(401).json({ message: "Compte suspendu" });
    }
    if (!(await verifyPassword(input.password, activeUser.passwordHash))) {
      return res.status(401).json({ message: "Identifiants invalides" });
    }

    const sessionUser = publicUser(activeUser);
    return res.json({ token: signToken(sessionUser), user: sessionUser });
  } catch (error) {
    return next(error);
  }
});

authRouter.get("/me", requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

authRouter.post("/forgot-password", async (req, res, next) => {
  try {
    const input = forgotPasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (user?.isActive) {
      try {
        await issuePasswordReset(user);
      } catch (error) {
        console.error("Password reset email failed", error);
      }
    }
    return res.json({ message: "Si ce compte existe, un courriel a été envoyé." });
  } catch (error) {
    return next(error);
  }
});

async function reactivateIfSuspensionExpired(user: NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>) {
  if (user.isActive) return user;
  if (!user.suspendedUntil || user.suspendedUntil > new Date()) return user;
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      isActive: true,
      suspendedAt: null,
      suspendedUntil: null,
      suspensionReason: null
    }
  });
  console.info("suspension_auto_reactivated", {
    userId: updated.id,
    email: updated.email
  });
  return updated;
}

authRouter.post("/reset-password", async (req, res, next) => {
  try {
    const input = resetPasswordSchema.parse(req.body);
    const tokenHash = hashResetToken(input.token);
    const token = await prisma.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!token || token.usedAt || token.expiresAt <= new Date() || !token.user.isActive) {
      return res.status(400).json({ message: "Lien invalide ou expiré" });
    }

    const passwordHash = await hashPassword(input.password);
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: token.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() }
      });
      if (claimed.count !== 1) throw new Error("RESET_TOKEN_USED");
      await tx.user.update({ where: { id: token.userId }, data: { passwordHash, passwordSetAt: new Date() } });
      await tx.passwordResetToken.updateMany({
        where: { userId: token.userId, usedAt: null },
        data: { usedAt: new Date() }
      });
    });
    return res.json({ message: "Mot de passe mis à jour" });
  } catch (error) {
    if (error instanceof Error && error.message === "RESET_TOKEN_USED") {
      return res.status(400).json({ message: "Lien déjà utilisé" });
    }
    return next(error);
  }
});

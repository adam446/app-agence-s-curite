import { createHash, randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { prisma } from "./prisma.js";
import { sendPasswordLink } from "./mail.js";

export function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function issuePasswordReset(user: Pick<User, "id" | "email" | "name">) {
  const token = randomBytes(32).toString("hex");
  const resetToken = await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() }
    });
    return tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashResetToken(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000)
      }
    });
  });

  try {
    await sendPasswordLink(user.email, user.name, token);
  } catch (error) {
    await prisma.passwordResetToken.delete({ where: { id: resetToken.id } });
    throw error;
  }
}

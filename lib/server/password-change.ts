import "server-only";

import { prisma } from "@/lib/server/prisma";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { consumeDistributedRateLimit } from "@/lib/server/rate-limit";
import { validatePassword } from "@/lib/server/users";

/**
 * Changes the password of a signed-in user.
 *
 * The current password is required, so an unattended session is not enough to
 * take over the account. Every existing session is invalidated.
 */
export async function changePassword({
  userId,
  currentPassword,
  newPassword,
}: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}) {
  // Counted per account, so changing network does not give more guesses.
  const throttle = await consumeDistributedRateLimit(`auth-password-change:${userId}`, {
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });

  if (!throttle.allowed) {
    return { ok: false as const, reason: "throttled" as const };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, isActive: true },
  });

  if (!user?.isActive || !user.passwordHash || !verifyPassword(currentPassword, user.passwordHash)) {
    return { ok: false as const, reason: "wrong_password" as const };
  }

  if (!validatePassword(newPassword)) {
    return { ok: false as const, reason: "weak_password" as const };
  }

  if (newPassword === currentPassword) {
    return { ok: false as const, reason: "same_password" as const };
  }

  const previousHash = user.passwordHash;
  const passwordHash = hashPassword(newPassword);

  return prisma.$transaction(async (tx) => {
    // Matching the old hash stops two simultaneous changes from both succeeding.
    const updated = await tx.user.updateMany({
      where: { id: userId, passwordHash: previousHash },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });

    if (updated.count !== 1) {
      return { ok: false as const, reason: "wrong_password" as const };
    }

    // A reset link requested earlier must not be able to replace the new password.
    await tx.userActionToken.updateMany({
      where: { userId, purpose: "password_reset", consumedAt: null },
      data: { consumedAt: new Date() },
    });

    return { ok: true as const };
  });
}

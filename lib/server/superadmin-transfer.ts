import "server-only";

import { verifyPassword } from "@/lib/server/password";
import { prisma } from "@/lib/server/prisma";
import { consumeDistributedRateLimit } from "@/lib/server/rate-limit";

/** Only an active, confirmed administrator can receive the role. */
const eligibleTarget = {
  role: "admin" as const,
  isActive: true,
  emailVerifiedAt: { not: null },
  passwordHash: { not: null },
};

export async function listSuperAdminCandidates() {
  return prisma.user.findMany({
    where: eligibleTarget,
    orderBy: { email: "asc" },
    select: { id: true, email: true, name: true },
  });
}

class TransferConflict extends Error {}

/**
 * Hands the superadmin role to another administrator.
 *
 * There is exactly one superadmin before and after: the current one becomes a
 * regular admin in the same transaction, and both are signed out everywhere.
 */
export async function transferSuperAdmin({
  actorUserId,
  targetUserId,
  password,
}: {
  actorUserId: string;
  targetUserId: string;
  password: string;
}) {
  const throttle = await consumeDistributedRateLimit(`auth-superadmin-transfer:${actorUserId}`, {
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });

  if (!throttle.allowed) {
    return { ok: false as const, reason: "throttled" as const };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { role: true, isActive: true, passwordHash: true },
  });

  if (
    actor?.role !== "superadmin" ||
    !actor.isActive ||
    !actor.passwordHash ||
    !verifyPassword(password, actor.passwordHash)
  ) {
    return { ok: false as const, reason: "wrong_password" as const };
  }

  // After the demotion the actor would match the rules for a new superadmin.
  if (targetUserId === actorUserId) {
    return { ok: false as const, reason: "ineligible" as const };
  }

  try {
    await prisma.$transaction(async (tx) => {
      // The role condition makes a second, simultaneous transfer match nothing.
      const demoted = await tx.user.updateMany({
        where: { id: actorUserId, role: "superadmin" },
        data: { role: "admin", sessionVersion: { increment: 1 } },
      });
      const promoted = await tx.user.updateMany({
        where: { ...eligibleTarget, id: targetUserId },
        data: { role: "superadmin", sessionVersion: { increment: 1 } },
      });

      if (demoted.count !== 1 || promoted.count !== 1) {
        throw new TransferConflict();
      }
    });
  } catch (error) {
    if (error instanceof TransferConflict) {
      return { ok: false as const, reason: "ineligible" as const };
    }

    throw error;
  }

  return { ok: true as const };
}

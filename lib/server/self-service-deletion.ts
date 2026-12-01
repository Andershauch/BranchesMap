import "server-only";

import { deleteAccountData } from "@/lib/server/account-deletion";
import { verifyPassword } from "@/lib/server/password";
import { prisma } from "@/lib/server/prisma";
import { consumeDistributedRateLimit } from "@/lib/server/rate-limit";

/**
 * Lets a signed-in citizen delete their own account.
 *
 * Admin accounts are refused, so nobody can leave the system without an
 * administrator by accident. They are deleted through the support process.
 */
export async function deleteOwnAccount({ userId, password }: { userId: string; password: string }) {
  const throttle = await consumeDistributedRateLimit(`auth-account-delete:${userId}`, {
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });

  if (!throttle.allowed) {
    return { ok: false as const, reason: "throttled" as const };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, role: true, passwordHash: true, isActive: true },
  });

  if (!user?.isActive || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
    return { ok: false as const, reason: "wrong_password" as const };
  }

  if (user.role !== "user") {
    return { ok: false as const, reason: "not_allowed" as const };
  }

  await deleteAccountData({ email: user.email });

  return { ok: true as const };
}

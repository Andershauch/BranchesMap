import "server-only";

import type { PrismaClient } from "@prisma/client";

import { pruneExpiredUserActionTokens } from "@/lib/server/action-token-maintenance";
import { prisma } from "@/lib/server/prisma";

/** The periods are documented in docs/v1-data-retention-and-deletion.md. */
const dayMs = 24 * 60 * 60 * 1000;
const defaultAuditRetentionDays = 180;
const maxAuditRetentionDays = 365;
const expiredInvitationRetentionDays = 30;

/**
 * Audit retention can be raised while an incident is investigated. Values
 * outside the documented range fail, so a typo can never delete logs early.
 */
export function parseAuditRetentionDays(value: string | undefined) {
  const trimmed = value?.trim();

  if (!trimmed) {
    return defaultAuditRetentionDays;
  }

  const days = Number(trimmed);

  if (!Number.isInteger(days) || days < defaultAuditRetentionDays || days > maxAuditRetentionDays) {
    throw new Error(
      `AUDIT_RETENTION_DAYS must be a whole number from ${defaultAuditRetentionDays} to ${maxAuditRetentionDays}.`,
    );
  }

  return days;
}

export async function pruneExpiredData({
  now = new Date(),
  auditRetentionDays = defaultAuditRetentionDays,
  dryRun = false,
  db = prisma,
}: {
  now?: Date;
  auditRetentionDays?: number;
  dryRun?: boolean;
  db?: PrismaClient;
} = {}) {
  const days = parseAuditRetentionDays(String(auditRetentionDays));
  const auditEventFilter = { createdAt: { lt: new Date(now.getTime() - days * dayMs) } };
  // A counter has no use once its window has closed.
  const rateLimitFilter = { resetAt: { lt: now } };
  // Accepted invitations stay until the account is deleted.
  const invitationFilter = {
    acceptedAt: null,
    expiresAt: { lt: new Date(now.getTime() - expiredInvitationRetentionDays * dayMs) },
  };

  if (dryRun) {
    const [auditEvents, rateLimitBuckets, invitations] = await Promise.all([
      db.auditEvent.count({ where: auditEventFilter }),
      db.rateLimitBucket.count({ where: rateLimitFilter }),
      db.userInvitation.count({ where: invitationFilter }),
    ]);

    return { dryRun, auditRetentionDays: days, auditEvents, rateLimitBuckets, invitations };
  }

  const tokens = await pruneExpiredUserActionTokens({ now, db });
  const auditEvents = await db.auditEvent.deleteMany({ where: auditEventFilter });
  const rateLimitBuckets = await db.rateLimitBucket.deleteMany({ where: rateLimitFilter });
  const invitations = await db.userInvitation.deleteMany({ where: invitationFilter });

  return {
    dryRun,
    auditRetentionDays: days,
    auditEvents: auditEvents.count,
    rateLimitBuckets: rateLimitBuckets.count,
    invitations: invitations.count,
    actionTokens: tokens.deleted,
  };
}

import "server-only";

import { Prisma, type PrismaClient } from "@prisma/client";

import { prisma } from "@/lib/server/prisma";

/**
 * Removes the data the database holds about one email address.
 *
 * It also works without an account, so someone who was invited but never signed
 * up can be deleted too. Log rows are kept for security history, but lose the
 * values that identify the person.
 */
function normalizeEmail(email: string) {
  const normalized = email.trim().toLowerCase();

  if (!normalized) {
    throw new Error("email is required.");
  }

  return normalized;
}

function auditEventsAbout(email: string, userId: string | null) {
  return Prisma.sql`
    lower("metadata"->>'email') = ${email}
    OR "metadata"->>'userId' = ${userId}
    OR ("entityType" = 'User' AND "entityId" = ${userId})
    OR (
      "entityType" = 'UserInvitation'
      AND "entityId" IN (SELECT "id" FROM "UserInvitation" WHERE "email" = ${email})
    )
  `;
}

// Keys look like "namespace:email:ip". The colons keep one address from matching a longer one.
function rateLimitBucketsAbout(email: string) {
  return Prisma.sql`strpos("key", ${`:${email}:`}) > 0`;
}

async function countRows(db: PrismaClient, table: Prisma.Sql, where: Prisma.Sql) {
  const rows = await db.$queryRaw<Array<{ count: number }>>(
    Prisma.sql`SELECT COUNT(*)::int AS "count" FROM ${table} WHERE ${where}`,
  );

  return rows[0]?.count ?? 0;
}

/** Reports what a deletion would remove, without changing anything. */
export async function planAccountDeletion({
  email,
  db = prisma,
}: {
  email: string;
  db?: PrismaClient;
}) {
  const normalizedEmail = normalizeEmail(email);
  const user = await db.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      role: true,
      createdAt: true,
      _count: { select: { savedSearches: true, searchFollows: true, invitations: true } },
    },
  });
  const [invitationsToAddress, auditEventsRedacted, rateLimitBucketsDeleted] = await Promise.all([
    db.userInvitation.count({ where: { email: normalizedEmail } }),
    countRows(db, Prisma.sql`"AuditEvent"`, auditEventsAbout(normalizedEmail, user?.id ?? null)),
    countRows(db, Prisma.sql`"RateLimitBucket"`, rateLimitBucketsAbout(normalizedEmail)),
  ]);

  return {
    email: normalizedEmail,
    user: user
      ? { id: user.id, email: user.email, role: user.role, createdAt: user.createdAt }
      : null,
    impact: {
      savedSearchesDeleted: user?._count.savedSearches ?? 0,
      searchFollowsDeleted: user?._count.searchFollows ?? 0,
      sentInvitationsDeleted: user?._count.invitations ?? 0,
      invitationsToAddressDeleted: invitationsToAddress,
      auditEventsRedacted,
      rateLimitBucketsDeleted,
    },
  };
}

export async function deleteAccountData({
  email,
  db = prisma,
}: {
  email: string;
  db?: PrismaClient;
}) {
  const normalizedEmail = normalizeEmail(email);

  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    // Runs before the invitations are deleted, because it looks them up.
    const auditEventsRedacted = await tx.$executeRaw(Prisma.sql`
      UPDATE "AuditEvent"
      SET
        "metadata" = CASE
          WHEN jsonb_typeof("metadata") = 'object' THEN "metadata" - 'email' - 'userId' - 'ip'
          ELSE "metadata"
        END,
        "entityId" = CASE
          WHEN "entityType" IN ('User', 'UserInvitation') THEN NULL
          ELSE "entityId"
        END
      WHERE ${auditEventsAbout(normalizedEmail, user?.id ?? null)}
    `);
    const invitations = await tx.userInvitation.deleteMany({ where: { email: normalizedEmail } });
    const rateLimitBucketsDeleted = await tx.$executeRaw(Prisma.sql`
      DELETE FROM "RateLimitBucket" WHERE ${rateLimitBucketsAbout(normalizedEmail)}
    `);

    if (user) {
      await tx.user.delete({ where: { id: user.id } });
    }

    return {
      userDeleted: Boolean(user),
      invitationsToAddressDeleted: invitations.count,
      auditEventsRedacted,
      rateLimitBucketsDeleted,
    };
  });
}

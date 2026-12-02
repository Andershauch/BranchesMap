import "server-only";

import type { PrismaClient } from "@prisma/client";

import { getImportFreshness } from "@/lib/jobindsats-period";
import { JOBINDSATS_SOURCE } from "@/lib/server/jobindsats-imports";
import { prisma } from "@/lib/server/prisma";

/**
 * Says whether the daily Jobindsats import is still running. A run that never
 * started, for example because the API key stopped working, leaves no row, so
 * the age of the last completed run is what reveals a problem.
 */
export async function getJobindsatsImportStatus({
  now = new Date(),
  db = prisma,
}: {
  now?: Date;
  db?: PrismaClient;
} = {}) {
  const [lastCompleted, lastRun, latestSnapshot] = await Promise.all([
    db.importRun.findFirst({
      where: { source: JOBINDSATS_SOURCE, status: "completed", finishedAt: { not: null } },
      orderBy: { finishedAt: "desc" },
      select: { finishedAt: true },
    }),
    db.importRun.findFirst({
      where: { source: JOBINDSATS_SOURCE },
      orderBy: { startedAt: "desc" },
      select: { status: true },
    }),
    db.municipalityJobSourceSnapshot.findFirst({
      where: { source: JOBINDSATS_SOURCE },
      orderBy: { period: "desc" },
      select: { period: true },
    }),
  ]);
  const lastCompletedAt = lastCompleted?.finishedAt ?? null;

  return {
    freshness: getImportFreshness({ lastCompletedAt, now }),
    lastCompletedAt,
    lastRunStatus: lastRun?.status ?? null,
    latestPeriod: latestSnapshot?.period ?? null,
  };
}

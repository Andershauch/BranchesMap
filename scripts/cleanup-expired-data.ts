import "dotenv/config";

import { parseAuditRetentionDays, pruneExpiredData } from "@/lib/server/data-retention";
import { disconnectPrismaScriptClient, prisma } from "./prisma-script-client";

async function main() {
  const result = await pruneExpiredData({
    auditRetentionDays: parseAuditRetentionDays(process.env.AUDIT_RETENTION_DAYS),
    dryRun: process.argv.includes("--dry-run"),
    db: prisma,
  });
  console.log(JSON.stringify(result));
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrismaScriptClient();
  });

import { deleteAccountData, planAccountDeletion } from "@/lib/server/account-deletion";
import { disconnectPrismaScriptClient, prisma } from "./prisma-script-client";

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function parseArgs(argv: string[]) {
  let email: string | null = null;
  let execute = false;
  let allowAdmin = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--execute") {
      execute = true;
      continue;
    }

    if (arg === "--allow-admin") {
      allowAdmin = true;
      continue;
    }

    if (arg === "--email") {
      email = argv[index + 1] ?? null;
      index += 1;
      continue;
    }

    if (arg.startsWith("--email=")) {
      email = arg.slice("--email=".length);
    }
  }

  return {
    email: email ? normalizeEmail(email) : null,
    execute,
    allowAdmin,
  };
}

function printUsage() {
  console.log("Usage:");
  console.log("  npm run user:delete -- --email user@example.com");
  console.log("  npm run user:delete -- --email user@example.com --execute");
  console.log("  npm run user:delete -- --email admin@example.com --execute --allow-admin");
}

async function main() {
  const { email, execute, allowAdmin } = parseArgs(process.argv.slice(2));

  if (!email) {
    printUsage();
    throw new Error("--email is required.");
  }

  const plan = await planAccountDeletion({ email, db: prisma });

  if ((plan.user?.role === "admin" || plan.user?.role === "superadmin") && !allowAdmin) {
    throw new Error(
      "Refusing to delete an admin or superadmin account without --allow-admin. Review the account carefully first.",
    );
  }

  console.log(JSON.stringify({ mode: execute ? "execute" : "dry-run", ...plan }, null, 2));

  if (!plan.user && Object.values(plan.impact).every((count) => count === 0)) {
    console.log(`Nothing is stored about ${plan.email}.`);
    return;
  }

  if (!execute) {
    console.log("Dry-run only. Re-run with --execute to delete the data.");
    return;
  }

  const result = await deleteAccountData({ email: plan.email, db: prisma });
  console.log(JSON.stringify(result, null, 2));
  console.log(`Deleted the data stored about ${plan.email}.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrismaScriptClient();
  });

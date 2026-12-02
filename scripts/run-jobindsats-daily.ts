import "dotenv/config";

import { spawnSync } from "node:child_process";

function runImportStep() {
  const command = process.platform === "win32" ? "cmd.exe" : "npm";
  const args =
    process.platform === "win32"
      ? ["/d", "/s", "/c", "npm run jobindsats:import:y25i07"]
      : ["run", "jobindsats:import:y25i07"];

  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
  });

  if (result.status !== 0) {
    throw new Error(`Jobindsats import step failed with exit code ${result.status ?? "unknown"}.`);
  }
}

function runTranslationSyncStep() {
  const command = process.platform === "win32" ? "cmd.exe" : "npm";
  const args =
    process.platform === "win32"
      ? ["/d", "/s", "/c", "npm run jobindsats:translations:sync-db"]
      : ["run", "jobindsats:translations:sync-db"];

  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
  });

  if (result.status !== 0) {
    throw new Error(`Jobindsats translation sync step failed with exit code ${result.status ?? "unknown"}.`);
  }
}

async function main() {
  console.log("Starting daily Jobindsats batch...");
  runImportStep();
  runTranslationSyncStep();
  console.log("Daily Jobindsats batch completed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

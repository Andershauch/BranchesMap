import "dotenv/config";

import { spawn, type ChildProcess } from "node:child_process";

import pg from "pg";

import { JOBINDSATS_SOURCE } from "../lib/server/jobindsats-imports";

/**
 * Keeps the Jobindsats import running on a machine we control, because
 * api.jobindsats.dk drops connections from cloud networks such as GitHub Actions and Vercel.
 *
 * Every hour it asks the database when the last import completed. When that is more than
 * JOBINDSATS_IMPORT_EVERY_HOURS ago (default 23), it runs `npm run jobindsats:daily`.
 * Because it checks on start, a run missed while the machine was off happens as soon as
 * the container is back. After a failure it waits a few hours before trying again.
 * Failures are recorded in ImportRun, so the daily health check on Vercel mails about them.
 */

const HOUR_MS = 60 * 60 * 1000;
const CHECK_INTERVAL_MS = HOUR_MS;
const RETRY_AFTER_FAILURE_MS = 3 * HOUR_MS;

function readEveryHours() {
  const value = Number.parseFloat(process.env.JOBINDSATS_IMPORT_EVERY_HOURS ?? "");
  return Number.isFinite(value) && value > 0 ? value : 23;
}

const everyMs = readEveryHours() * HOUR_MS;

let child: ChildProcess | null = null;
let lastFailureAt: number | null = null;
let stopping = false;
let timer: NodeJS.Timeout | null = null;

function log(message: string) {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

async function getLastCompletedAt() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is required.");
  }

  // A short-lived connection per check: an idle pooled connection would be closed by
  // the database between the hourly checks anyway.
  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    const result = await client.query<{ last: Date | null }>(
      `SELECT max("finishedAt") AS last FROM "ImportRun" WHERE source = $1 AND status = 'completed'`,
      [JOBINDSATS_SOURCE],
    );
    return result.rows[0]?.last ?? null;
  } finally {
    await client.end();
  }
}

function runImport() {
  return new Promise<number>((resolve) => {
    const command = process.platform === "win32" ? "npm.cmd" : "npm";
    child = spawn(command, ["run", "jobindsats:daily"], {
      stdio: "inherit",
      env: process.env,
      shell: process.platform === "win32",
    });
    child.on("exit", (code) => {
      child = null;
      resolve(code ?? 1);
    });
    child.on("error", (error) => {
      log(`Could not start the import: ${error.message}`);
    });
  });
}

async function check() {
  if (stopping || child) {
    return;
  }

  try {
    if (lastFailureAt && Date.now() - lastFailureAt < RETRY_AFTER_FAILURE_MS) {
      return;
    }

    const lastCompletedAt = await getLastCompletedAt();

    if (lastCompletedAt && Date.now() - lastCompletedAt.getTime() < everyMs) {
      log(`Last import completed ${lastCompletedAt.toISOString()}. Nothing to do.`);
      return;
    }

    log(lastCompletedAt ? `Last import completed ${lastCompletedAt.toISOString()}. Starting import.` : "No completed import found. Starting import.");
    const exitCode = await runImport();

    if (exitCode === 0) {
      lastFailureAt = null;
      log("Import completed.");
    } else {
      lastFailureAt = Date.now();
      log(`Import failed with exit code ${exitCode}. Next attempt in ${RETRY_AFTER_FAILURE_MS / HOUR_MS} hours at the earliest.`);
    }
  } catch (error) {
    log(`Check failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function stop(signal: NodeJS.Signals) {
  stopping = true;
  if (timer) {
    clearInterval(timer);
  }
  log(`${signal} received; stopping.`);

  if (child) {
    child.kill(signal);
    child.on("exit", () => process.exit(0));
  } else {
    process.exit(0);
  }
}

process.on("SIGTERM", stop);
process.on("SIGINT", stop);

log(`Jobindsats scheduler started. Imports when the last one is more than ${everyMs / HOUR_MS} hours old; checks every hour.`);
void check();
timer = setInterval(() => void check(), CHECK_INTERVAL_MS);

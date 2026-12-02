import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import {
  buildImportHealthAlert,
  buildTestAlert,
  buildWorkflowFailureAlert,
  parseAlertRecipients,
  type OperationsAlert,
} from "@/lib/ops-alerts";
import { sendOperationsAlertEmail } from "@/lib/server/email";
import { getJobindsatsImportStatus } from "@/lib/server/import-status";
import { getTrustedAppBaseUrl } from "@/lib/server/request-origin";

/** Constant-time comparison that also hides the length of the secret. */
export function secretsMatch(provided: string | null | undefined, expected: string | null | undefined) {
  if (!provided || !expected) {
    return false;
  }

  const digest = (value: string) => createHash("sha256").update(value).digest();

  return timingSafeEqual(digest(provided), digest(expected));
}

function adminUrl() {
  return new URL("/da/admin", getTrustedAppBaseUrl()).toString();
}

async function deliver(alert: OperationsAlert | null) {
  if (!alert) {
    return { sent: false as const, reason: "healthy" as const };
  }

  const recipients = parseAlertRecipients(process.env.ALERT_RECIPIENTS);

  if (recipients.length === 0) {
    return { sent: false as const, reason: "no_recipients" as const };
  }

  await sendOperationsAlertEmail({ to: recipients, ...alert });

  return { sent: true as const, recipients: recipients.length };
}

/** Run by the daily cron: mails only when the import is stale, never ran, or its last attempt failed. */
export async function checkImportHealthAndAlert() {
  const status = await getJobindsatsImportStatus();

  return {
    freshness: status.freshness,
    lastRunStatus: status.lastRunStatus,
    ...(await deliver(buildImportHealthAlert(status, { adminUrl: adminUrl() }))),
  };
}

/** Called by the import workflow itself when a run fails. */
export function sendWorkflowFailureAlert(runId: string | null) {
  return deliver(buildWorkflowFailureAlert({ runId, adminUrl: adminUrl() }));
}

export function sendTestAlert() {
  return deliver(buildTestAlert({ adminUrl: adminUrl() }));
}

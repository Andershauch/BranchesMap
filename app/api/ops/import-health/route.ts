import { NextRequest } from "next/server";

import { buildRateLimitKey, consumeDistributedRateLimit } from "@/lib/server/rate-limit";
import {
  checkImportHealthAndAlert,
  secretsMatch,
  sendTestAlert,
  sendWorkflowFailureAlert,
} from "@/lib/server/import-alerts";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { jsonSecurityResponse } from "@/lib/server/security";

/**
 * Operations alerts about the Jobindsats import.
 *
 * - GET is called daily by Vercel Cron with `Authorization: Bearer <CRON_SECRET>`. It mails the
 *   alert recipients only when the import is stale, never ran, or its last attempt failed.
 *   It also catches a workflow that GitHub no longer starts.
 * - POST is called by the import workflow when a run fails, or by the test workflow with
 *   `?test=1`. It uses the same shared secret as the follow check.
 *
 * Recipients come from `ALERT_RECIPIENTS`, so no address is kept in the public repository.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function guard(request: NextRequest, authorized: boolean) {
  const rateLimit = await consumeDistributedRateLimit(buildRateLimitKey("ops-import-health", request.headers), {
    limit: 20,
    windowMs: 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return jsonSecurityResponse(
      { ok: false, error: "Too many requests." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  if (!authorized) {
    await recordSecurityEvent({
      action: "unauthorized_request",
      entityType: "ImportRun",
      metadata: { route: "/api/ops/import-health" },
    });

    return jsonSecurityResponse({ ok: false, error: "Not authorized." }, { status: 401 });
  }

  return null;
}

async function respond(work: () => Promise<Record<string, unknown>>) {
  try {
    return jsonSecurityResponse({ ok: true, ...(await work()) });
  } catch (error) {
    console.error("Import health alert failed.", error);
    return jsonSecurityResponse({ ok: false, error: "The alert could not be sent." }, { status: 502 });
  }
}

export async function GET(request: NextRequest) {
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
  const denied = await guard(request, secretsMatch(bearer, process.env.CRON_SECRET?.trim()));

  return denied ?? respond(checkImportHealthAndAlert);
}

export async function POST(request: NextRequest) {
  const provided = request.headers.get("x-follows-check-secret")?.trim();
  const denied = await guard(request, secretsMatch(provided, process.env.FOLLOW_CHECK_SECRET?.trim()));

  if (denied) {
    return denied;
  }

  if (request.nextUrl.searchParams.get("test") === "1") {
    return respond(sendTestAlert);
  }

  const run = request.nextUrl.searchParams.get("run");
  const runId = run && /^\d{1,20}$/.test(run) ? run : null;

  return respond(() => sendWorkflowFailureAlert(runId));
}

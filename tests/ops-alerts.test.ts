import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildImportHealthAlert,
  buildTestAlert,
  buildWorkflowFailureAlert,
  parseAlertRecipients,
} from "@/lib/ops-alerts";

const adminUrl = "https://example.test/da/admin";
const completedAt = new Date("2026-11-28T10:00:00.000Z");

test("alert recipients are cleaned, de-duplicated and capped", () => {
  assert.deepEqual(parseAlertRecipients(undefined), []);
  assert.deepEqual(parseAlertRecipients("  "), []);
  assert.deepEqual(parseAlertRecipients("A@Example.test, b@example.test; a@example.test not-an-address"), [
    "a@example.test",
    "b@example.test",
  ]);
  assert.equal(parseAlertRecipients("1@x.test 2@x.test 3@x.test 4@x.test 5@x.test 6@x.test").length, 5);
});

test("a healthy import sends nothing", () => {
  assert.equal(buildImportHealthAlert({ freshness: "ok", lastCompletedAt: completedAt, lastRunStatus: "completed" }, { adminUrl }), null);
  assert.equal(buildImportHealthAlert({ freshness: "ok", lastCompletedAt: completedAt, lastRunStatus: null }, { adminUrl }), null);
});

test("a stale, missing or failing import produces a Danish alert with links", () => {
  const stale = buildImportHealthAlert({ freshness: "stale", lastCompletedAt: completedAt, lastRunStatus: "completed" }, { adminUrl });
  assert.ok(stale);
  assert.match(stale.text, /over 3 døgn/);
  assert.match(stale.text, /28\. november 2026/);
  assert.match(stale.text, /actions\/workflows\/jobindsats-daily\.yml/);
  assert.match(stale.text, /example\.test\/da\/admin/);

  const never = buildImportHealthAlert({ freshness: "never", lastCompletedAt: null, lastRunStatus: null }, { adminUrl });
  assert.match(never?.text ?? "", /aldrig kørt en vellykket/);

  const failed = buildImportHealthAlert({ freshness: "ok", lastCompletedAt: completedAt, lastRunStatus: "failed" }, { adminUrl });
  assert.match(failed?.text ?? "", /mislykkedes/);
});

test("workflow and test alerts never include an address or a secret", () => {
  const failure = buildWorkflowFailureAlert({ runId: "123456", adminUrl });
  assert.match(failure.text, /actions\/runs\/123456/);
  assert.equal(buildWorkflowFailureAlert({ runId: null, adminUrl }).text.includes("actions/runs/"), false);
  assert.match(buildTestAlert({ adminUrl }).subject, /Testbesked/);

  for (const alert of [failure, buildTestAlert({ adminUrl })]) {
    assert.doesNotMatch(`${alert.subject}${alert.text}`, /@(?!example)/);
  }
});

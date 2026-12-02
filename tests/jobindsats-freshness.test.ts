import assert from "node:assert/strict";
import { test } from "node:test";

import { formatJobindsatsPeriod, getImportFreshness, importStaleAfterHours } from "@/lib/jobindsats-period";

test("formats a monthly Jobindsats period as a month name", () => {
  assert.equal(formatJobindsatsPeriod("2026M10", "da"), "oktober 2026");
  assert.equal(formatJobindsatsPeriod("2026M01", "en"), "January 2026");
  assert.equal(formatJobindsatsPeriod("2025M12", "de"), "Dezember 2025");
  assert.equal(formatJobindsatsPeriod("2026K3", "da"), "2026K3", "other period types are shown as they are");
  assert.equal(formatJobindsatsPeriod("2026M13", "da"), "2026M13");
});

test("a daily import is stale only after three days without a success", () => {
  const now = new Date("2026-12-02T12:00:00.000Z");
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000);

  assert.equal(importStaleAfterHours, 72);
  assert.equal(getImportFreshness({ lastCompletedAt: null, now }), "never");
  assert.equal(getImportFreshness({ lastCompletedAt: hoursAgo(1), now }), "ok");
  assert.equal(getImportFreshness({ lastCompletedAt: hoursAgo(31), now }), "ok", "scheduled runs have started 31 hours apart");
  assert.equal(getImportFreshness({ lastCompletedAt: hoursAgo(72), now }), "ok");
  assert.equal(getImportFreshness({ lastCompletedAt: hoursAgo(73), now }), "stale");
});

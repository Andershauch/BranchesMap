import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultStartMunicipalitySlug, resolveStartSlug } from "@/lib/home-start";

const available = ["naestved", "koge", "soro"];

test("a link wins over the administrator's choice, which wins over the default", () => {
  assert.equal(defaultStartMunicipalitySlug, "naestved");
  assert.equal(resolveStartSlug({ requested: "soro", configured: "koge", available }), "soro");
  assert.equal(resolveStartSlug({ requested: null, configured: "koge", available }), "koge");
  assert.equal(resolveStartSlug({ requested: null, configured: null, available }), "naestved");
});

test("a municipality the map cannot show is skipped", () => {
  assert.equal(resolveStartSlug({ requested: "unknown", configured: "koge", available }), "koge");
  assert.equal(resolveStartSlug({ requested: null, configured: "gone", available }), "naestved");
  assert.equal(resolveStartSlug({ requested: null, configured: "gone", available: ["koge"] }), null);
  assert.equal(resolveStartSlug({ requested: null, configured: null, available: [] }), null);
});

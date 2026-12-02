import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultStartMunicipalitySlug, parseStartView, resolveStartSlug } from "@/lib/home-start";
import { unionSignificantBounds } from "@/lib/map-bounds";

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

test("a saved start view is only accepted when every value is sane", () => {
  const view = { slug: "halsnaes", x: 410.5, y: 320, zoomFactor: 1.2 };

  assert.deepEqual(parseStartView(view), view);
  assert.deepEqual(parseStartView(JSON.stringify(view)), view, "also when read back from storage");
  assert.equal(parseStartView(null), null);
  assert.equal(parseStartView("not json"), null);
  assert.equal(parseStartView({ ...view, slug: "../x" }), null);
  assert.equal(parseStartView({ ...view, x: 901 }), null);
  assert.equal(parseStartView({ ...view, y: -1 }), null);
  assert.equal(parseStartView({ ...view, zoomFactor: 0 }), null);
  assert.equal(parseStartView({ ...view, zoomFactor: Number.NaN }), null);
  assert.equal(parseStartView({ ...view, x: "410" }), null);
});

test("a small island does not pull the centre of a municipality out to sea", () => {
  const mainland = { x0: 100, y0: 300, x1: 160, y1: 340 };
  const island = { x0: 90, y0: 60, x1: 96, y1: 66 };

  assert.deepEqual(unionSignificantBounds([mainland, island]), { x: 100, y: 300, width: 60, height: 40, area: 2400 });
});

test("two large parts are centred together, and a single part is left as it is", () => {
  const west = { x0: 0, y0: 0, x1: 40, y1: 40 };
  const east = { x0: 100, y0: 0, x1: 140, y1: 40 };

  assert.deepEqual(unionSignificantBounds([west, east]), { x: 0, y: 0, width: 140, height: 40, area: 5600 });
  assert.deepEqual(unionSignificantBounds([west]), { x: 0, y: 0, width: 40, height: 40, area: 1600 });
});

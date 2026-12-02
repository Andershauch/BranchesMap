import assert from "node:assert/strict";
import { test } from "node:test";

import {
  addFollow,
  applyBaseline,
  getUpdatedSlugs,
  markSeen,
  parseLocalFollows,
  removeFollow,
  serializeLocalFollows,
  toShortVersion,
} from "@/lib/local-follows";

const now = new Date("2026-12-02T10:00:00.000Z");
const v1 = "aaaaaaaaaaaaaaaa";
const v2 = "bbbbbbbbbbbbbbbb";

test("following adds once, newest first, and unfollowing removes", () => {
  const first = addFollow([], "naestved", v1, now);
  assert.equal(first.length, 1);
  assert.deepEqual(first[0], { slug: "naestved", followedAt: now.toISOString(), seenVersion: v1 });
  assert.equal(addFollow(first, "naestved", v2, now), first, "a second follow changes nothing");

  const two = addFollow(first, "koge", null, now);
  assert.deepEqual(two.map((follow) => follow.slug), ["koge", "naestved"]);
  assert.equal(two[0]?.seenVersion, null);
  assert.deepEqual(removeFollow(two, "koge").map((follow) => follow.slug), ["naestved"]);
  assert.equal(removeFollow(two, "unknown"), two);
  assert.equal(addFollow(first, "../x", v1, now), first, "an invalid slug is refused");
});

test("a municipality is marked updated only when its version differs from the one seen", () => {
  const follows = addFollow(addFollow([], "naestved", v1, now), "koge", v1, now);

  assert.deepEqual(getUpdatedSlugs(follows, null), []);
  assert.deepEqual(getUpdatedSlugs(follows, { naestved: v1, koge: v1 }), []);
  assert.deepEqual(getUpdatedSlugs(follows, { naestved: v2, koge: v1 }), ["naestved"]);
  assert.deepEqual(getUpdatedSlugs(follows, { naestved: v2 }), ["naestved"], "a missing version is not an update");

  const seen = markSeen(follows, "naestved", v2);
  assert.deepEqual(getUpdatedSlugs(seen, { naestved: v2, koge: v1 }), []);
  assert.equal(markSeen(follows, "naestved", "not-a-version"), follows);
  assert.equal(markSeen(follows, "naestved", v1), follows, "nothing changes when it was already seen");
});

test("a municipality followed before versions were known starts from the first version it is given", () => {
  const follows = addFollow([], "naestved", null, now);

  assert.deepEqual(getUpdatedSlugs(follows, { naestved: v1 }), [], "no baseline, so no update");
  const based = applyBaseline(follows, { naestved: v1 });
  assert.equal(based[0]?.seenVersion, v1);
  assert.equal(applyBaseline(based, { naestved: v2 }), based, "an existing baseline is never overwritten");
  assert.equal(applyBaseline(follows, {}), follows);
});

test("stored text is read defensively", () => {
  const stored = serializeLocalFollows(addFollow([], "naestved", v1, now));

  assert.deepEqual(parseLocalFollows(stored).map((follow) => follow.slug), ["naestved"]);
  assert.deepEqual(parseLocalFollows(null), []);
  assert.deepEqual(parseLocalFollows("{broken"), []);
  assert.deepEqual(parseLocalFollows('{"follows":"nope"}'), []);

  const messy = JSON.stringify({
    follows: [
      { slug: "naestved", followedAt: now.toISOString(), seenVersion: "<script>" },
      { slug: "naestved", followedAt: now.toISOString(), seenVersion: v1 },
      { slug: "../etc", followedAt: now.toISOString(), seenVersion: v1 },
      { slug: "koge", followedAt: "not a date", seenVersion: v1 },
      null,
      { slug: "soro", followedAt: now.toISOString(), seenVersion: v2 },
    ],
  });
  assert.deepEqual(parseLocalFollows(messy).map((follow) => [follow.slug, follow.seenVersion]), [
    ["naestved", null],
    ["soro", v2],
  ]);
});

test("the short version is a fixed-length prefix of the hash", () => {
  assert.equal(toShortVersion("0123456789abcdef0123456789abcdef"), "0123456789abcdef");
});

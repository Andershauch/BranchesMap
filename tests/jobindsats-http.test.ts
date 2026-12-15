import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { fetchJobindsatsJson, parseJobindsatsJson } from "@/lib/server/jobindsats-http";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch(responses: Array<Response | Error>) {
  let calls = 0;
  globalThis.fetch = (async () => {
    const next = responses[calls];
    calls += 1;
    if (next instanceof Error) {
      throw next;
    }
    return next;
  }) as typeof fetch;
  return () => calls;
}

const noSleep = async () => {};

test("a byte order mark before the JSON is ignored", () => {
  assert.deepEqual(parseJobindsatsJson('﻿{"a":1}'), { a: 1 });
  assert.throws(() => parseJobindsatsJson("  "), /empty response/);
});

test("connection errors and 5xx are retried until an answer arrives", async () => {
  const calls = stubFetch([
    new TypeError("fetch failed"),
    new Response("busy", { status: 503 }),
    new Response('{"rows":[]}', { status: 200 }),
  ]);
  const waits: number[] = [];

  const result = await fetchJobindsatsJson("/data/y25i07", {
    token: "t",
    retryDelaysMs: [1, 2, 3],
    sleep: noSleep,
    onRetry: ({ waitMs }) => waits.push(waitMs),
  });

  assert.deepEqual(result, { rows: [] });
  assert.equal(calls(), 3);
  assert.deepEqual(waits, [1, 2]);
});

test("a rejected token fails at once without retrying", async () => {
  const calls = stubFetch([new Response("no", { status: 401, statusText: "Unauthorized" })]);

  await assert.rejects(
    fetchJobindsatsJson("/table/y25i07", { token: "bad", retryDelaysMs: [1, 2], sleep: noSleep }),
    /401 Unauthorized/,
  );
  assert.equal(calls(), 1);
});

test("the last error is reported when every attempt fails", async () => {
  const calls = stubFetch([new TypeError("fetch failed"), new TypeError("fetch failed")]);

  await assert.rejects(
    fetchJobindsatsJson("/table/y25i07", { token: "t", retryDelaysMs: [1], sleep: noSleep }),
    /fetch failed/,
  );
  assert.equal(calls(), 2);
});

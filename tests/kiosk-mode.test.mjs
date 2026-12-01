import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

import kiosk from "../lib/kiosk-mode.ts";
import proxyModule from "../proxy.ts";

const { isBlockedOnKiosk, isSessionCookieName, requestHasKioskCookie, resolveKioskMode } = kiosk;
const { proxy } = proxyModule;

function request(path, cookie) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(`https://jobvej.example.test${path}`, { headers });
}

function setCookies(response) {
  return response.headers.getSetCookie();
}

/** The cookie header that server components and route handlers will receive. */
function forwardedCookies(response) {
  return response.headers.get("x-middleware-request-cookie") ?? "";
}

test("kiosk mode follows the query flag first and the device cookie second", () => {
  assert.equal(resolveKioskMode("1", false), true);
  assert.equal(resolveKioskMode(null, true), true);
  assert.equal(resolveKioskMode("0", true), false);
  assert.equal(resolveKioskMode(null, false), false);
});

test("recognises session cookies, including secure and chunked ones", () => {
  assert.equal(isSessionCookieName("authjs.session-token"), true);
  assert.equal(isSessionCookieName("__Secure-authjs.session-token.1"), true);
  assert.equal(isSessionCookieName("authjs.csrf-token"), false);
  assert.equal(isSessionCookieName("NEXT_LOCALE"), false);
});

test("reads the kiosk mark from a cookie header", () => {
  assert.equal(requestHasKioskCookie(new Headers({ cookie: "a=1; jobvej_kiosk=1" })), true);
  assert.equal(requestHasKioskCookie(new Headers({ cookie: "not_jobvej_kiosk=1" })), false);
  assert.equal(requestHasKioskCookie(new Headers()), false);
});

test("blocks account pages and APIs but not the public map", () => {
  for (const path of ["/da/login", "/da/account", "/en/register", "/da/follows", "/da/admin/users", "/da/invite/abc", "/api/auth/callback/credentials", "/api/follows"]) {
    assert.equal(isBlockedOnKiosk(path), true, path);
  }
  for (const path of ["/da", "/da/kommuner/naestved", "/api/jobs", "/api/home-state"]) {
    assert.equal(isBlockedOnKiosk(path), false, path);
  }
});

test("opening the kiosk marks the device and removes an existing session", () => {
  const response = proxy(request("/da?kiosk=1", "__Secure-authjs.session-token=secret; NEXT_LOCALE=da"));
  const cookies = setCookies(response);

  assert.ok(cookies.some((cookie) => cookie.startsWith("jobvej_kiosk=1;")));
  assert.ok(cookies.some((cookie) => cookie.startsWith("__Secure-authjs.session-token=;") && /Max-Age=0/i.test(cookie) && /Secure/i.test(cookie)));
  assert.match(forwardedCookies(response), /jobvej_kiosk=1/);
  assert.doesNotMatch(forwardedCookies(response), /session-token/);
});

test("a marked kiosk stays locked after the query flag is gone", () => {
  const page = proxy(request("/da/login", "jobvej_kiosk=1"));
  assert.equal(page.status, 303);
  assert.equal(page.headers.get("location"), "https://jobvej.example.test/da?kiosk=1");

  const api = proxy(request("/api/auth/callback/credentials", "jobvej_kiosk=1"));
  assert.equal(api.status, 403);
});

test("kiosk=0 releases the device, and ordinary visitors are unaffected", () => {
  const released = proxy(request("/da/login?kiosk=0", "jobvej_kiosk=1"));
  assert.equal(released.status, 200);
  assert.ok(setCookies(released).some((cookie) => cookie.startsWith("jobvej_kiosk=;")));

  const phone = proxy(request("/da/login", "authjs.session-token=secret"));
  assert.equal(phone.status, 200);
  assert.ok(!setCookies(phone).some((cookie) => cookie.includes("jobvej_kiosk") || cookie.includes("session-token")));
});

/**
 * Kiosk mode runs on a shared reception screen, so nobody may be signed in there.
 *
 * `?kiosk=1` marks the browser with a cookie, because the query flag is lost as
 * soon as the visitor navigates. `?kiosk=0` removes the mark again. The QR
 * handoff URL carries no flag, so phones are never affected.
 */
export const kioskCookieName = "jobvej_kiosk";
export const kioskCookieMaxAgeSeconds = 60 * 60 * 24 * 365;

const sessionCookiePattern = /^(__Secure-)?authjs\.session-token(\.\d+)?$/;
const accountSections = new Set([
  "account",
  "admin",
  "follows",
  "forgot-password",
  "invite",
  "login",
  "register",
  "reset-password",
  "saved-searches",
  "setup",
  "verify-email",
]);

export function isSessionCookieName(name: string) {
  return sessionCookiePattern.test(name);
}

export function resolveKioskMode(queryValue: string | null, hasKioskCookie: boolean) {
  if (queryValue === "1") {
    return true;
  }

  if (queryValue === "0") {
    return false;
  }

  return hasKioskCookie;
}

export function requestHasKioskCookie(headers: Headers) {
  return (headers.get("cookie") ?? "")
    .split(";")
    .some((part) => part.trim() === `${kioskCookieName}=1`);
}

/** Account pages and account APIs that must be unreachable on a kiosk. */
export function isBlockedOnKiosk(pathname: string) {
  const [, first, second] = pathname.split("/");

  if (first === "api") {
    return second === "auth" || second === "follows" || second === "saved-searches";
  }

  return accountSections.has(second ?? "");
}

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { defaultLocale, isValidLocale, locales, type AppLocale } from "@/lib/i18n/config";
import {
  isBlockedOnKiosk,
  isSessionCookieName,
  kioskCookieMaxAgeSeconds,
  kioskCookieName,
  resolveKioskMode,
} from "@/lib/kiosk-mode";
import { applySecurityHeaders } from "@/lib/server/security";

function getPreferredLocale(request: NextRequest): AppLocale {
  const cookieLocale = request.cookies.get("NEXT_LOCALE")?.value;

  if (cookieLocale && isValidLocale(cookieLocale)) {
    return cookieLocale;
  }

  const acceptedLanguages = request.headers
    .get("accept-language")
    ?.split(",")
    .map((value) => value.split(";")[0]?.trim().toLowerCase())
    .filter(Boolean) ?? [];

  for (const language of acceptedLanguages) {
    if (language.startsWith("da")) {
      return "da";
    }

    if (language.startsWith("en")) {
      return "en";
    }
  }

  return defaultLocale;
}

function cookieOptions(request: NextRequest) {
  return {
    path: "/",
    sameSite: "lax" as const,
    secure: request.nextUrl.protocol === "https:",
  };
}

/** Removes any session from a kiosk, both for this request and in the browser. */
function expireSessionCookies(response: NextResponse, names: string[]) {
  for (const name of names) {
    response.cookies.set(name, "", { path: "/", maxAge: 0, secure: name.startsWith("__Secure-"), httpOnly: true });
  }
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const kioskQuery = searchParams.get("kiosk");
  const kiosk = resolveKioskMode(kioskQuery, request.cookies.get(kioskCookieName)?.value === "1");
  const sessionCookieNames = kiosk
    ? request.cookies.getAll().map((cookie) => cookie.name).filter(isSessionCookieName)
    : [];

  if (kiosk) {
    for (const name of sessionCookieNames) {
      request.cookies.delete(name);
    }
    // Server components and route handlers must see the kiosk mark on the first visit too.
    request.cookies.set(kioskCookieName, "1");
  } else if (kioskQuery === "0") {
    request.cookies.delete(kioskCookieName);
  }

  function finalize(response: NextResponse) {
    if (kiosk) {
      response.cookies.set(kioskCookieName, "1", {
        ...cookieOptions(request),
        httpOnly: true,
        maxAge: kioskCookieMaxAgeSeconds,
      });
      expireSessionCookies(response, sessionCookieNames);
    } else if (kioskQuery === "0") {
      response.cookies.delete(kioskCookieName);
    }

    return response;
  }

  const isApiRequest = pathname === "/api" || pathname.startsWith("/api/");
  const pathnameHasLocale = locales.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );

  if (!isApiRequest && !pathnameHasLocale) {
    const locale = getPreferredLocale(request);
    const nextUrl = request.nextUrl.clone();
    nextUrl.pathname = `/${locale}${pathname}`;

    const response = applySecurityHeaders(NextResponse.redirect(nextUrl));
    response.cookies.set("NEXT_LOCALE", locale, cookieOptions(request));

    return finalize(response);
  }

  const localeInPath = pathname.split("/")[1];

  if (kiosk && isBlockedOnKiosk(pathname)) {
    if (isApiRequest) {
      return finalize(applySecurityHeaders(NextResponse.json({ ok: false, error: "Not available on kiosk." }, { status: 403 })));
    }

    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = `/${isValidLocale(localeInPath ?? "") ? localeInPath : defaultLocale}`;
    homeUrl.search = "?kiosk=1";

    return finalize(applySecurityHeaders(NextResponse.redirect(homeUrl, 303)));
  }

  const response = applySecurityHeaders(NextResponse.next({ request: { headers: request.headers } }));

  if (localeInPath && isValidLocale(localeInPath)) {
    response.cookies.set("NEXT_LOCALE", localeInPath, cookieOptions(request));
  }

  return finalize(response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};

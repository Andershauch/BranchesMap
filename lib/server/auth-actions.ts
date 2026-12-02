"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { signIn, signOut } from "@/auth";
import { recordAuditEvent } from "@/lib/server/audit";
import { getCurrentUser } from "@/lib/server/auth";
import {
  buildRateLimitKey,
  consumeDistributedRateLimitGroup,
  getRateLimitClientIp,
} from "@/lib/server/rate-limit";
import {
  parseLocaleValue,
  parseNormalizedEmail,
  parseOptionalString,
  parseSafeRedirectPath,
} from "@/lib/server/input-validation";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { authenticateUser } from "@/lib/server/users";

/**
 * Server actions for staff sign-in and sign-out. There is no registration:
 * only people the superadmin has invited can have an account.
 *
 * These actions are responsible for:
 * - parsing untrusted form input
 * - applying auth-specific rate limits
 * - recording audit and security events
 * - preserving safe post-auth redirects
 */
function withParams(pathname: string, params: Record<string, string | null | undefined>) {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value) {
      search.set(key, value);
    }
  }

  const query = search.toString();
  return query ? `${pathname}?${query}` : pathname;
}

async function getAuthRequestHeaders() {
  try {
    return new Headers(await headers());
  } catch {
    return new Headers();
  }
}

function consumeAuthAttemptLimit(namespace: string, email: string, requestHeaders: Headers) {
  return consumeDistributedRateLimitGroup([
    {
      key: buildRateLimitKey(`${namespace}-ip`, requestHeaders),
      limit: namespace === "auth-login" ? 40 : 25,
      windowMs: 15 * 60 * 1000,
    },
    {
      key: buildRateLimitKey(namespace, requestHeaders, email || "unknown"),
      limit: namespace === "auth-login" ? 8 : 6,
      windowMs: 15 * 60 * 1000,
    },
  ]);
}

export async function loginAction(formData: FormData) {
  // Login is throttled on both IP and email dimensions to make low-volume abuse
  // more expensive.
  const locale = parseLocaleValue(formData.get("locale"));
  const redirectTo = parseSafeRedirectPath(locale, formData.get("redirectTo"), `/${locale}/admin`);
  const email = parseNormalizedEmail(formData.get("email"));
  const password = parseOptionalString(formData.get("password"));
  const requestHeaders = await getAuthRequestHeaders();
  const clientIp = getRateLimitClientIp(requestHeaders);
  const throttle = await consumeAuthAttemptLimit("auth-login", email, requestHeaders);

  if (!throttle.allowed) {
    await recordSecurityEvent({
      action: "auth_throttled",
      entityType: "User",
      metadata: {
        flow: "login",
        email,
        ip: clientIp,
      },
    });

    redirect(withParams(`/${locale}/login`, { error: "invalid_credentials", redirectTo }));
  }

  if (!email || !password) {
    await recordSecurityEvent({
      action: "auth_failure",
      entityType: "User",
      metadata: {
        flow: "login",
        reason: "missing_fields",
        email,
        ip: clientIp,
      },
    });
    redirect(withParams(`/${locale}/login`, { error: "missing_fields", redirectTo }));
  }

  const user = await authenticateUser({ email, password });
  if (!user.ok) {
    await recordSecurityEvent({
      action: "auth_failure",
      entityType: "User",
      metadata: {
        flow: "login",
        reason: user.reason,
        email,
        ip: clientIp,
      },
    });
    // An account that was never confirmed looks like a wrong password: nobody signs up any more.
    redirect(
      withParams(`/${locale}/login`, {
        error: user.reason === "email_not_verified" ? "invalid_credentials" : user.reason,
        redirectTo,
      }),
    );
  }

  await recordAuditEvent({
    userId: user.user.id,
    action: "auth.login",
    entityType: "User",
    entityId: user.user.id,
    metadata: { locale },
  });

  await signIn("credentials", {
    email,
    password,
    redirectTo,
  });
}

export async function logoutAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const user = await getCurrentUser();

  if (user) {
    await recordAuditEvent({
      userId: user.id,
      action: "auth.logout",
      entityType: "User",
      entityId: user.id,
      metadata: { locale },
    });
  }

  await signOut({ redirectTo: `/${locale}` });
}

"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { signOut } from "@/auth";
import { recordAuditEvent } from "@/lib/server/audit";
import { getCurrentUser } from "@/lib/server/auth";
import { changePassword } from "@/lib/server/password-change";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { requestPasswordReset, resetPassword } from "@/lib/server/account-tokens";
import { buildRateLimitKey, consumeDistributedRateLimitGroup, getRateLimitClientIp } from "@/lib/server/rate-limit";
import { parseLocaleValue, parseNormalizedEmail, parseOptionalString } from "@/lib/server/input-validation";

async function limitAction(name: string, email: string) {
  const requestHeaders = new Headers(await headers());
  const ip = getRateLimitClientIp(requestHeaders);
  const result = await consumeDistributedRateLimitGroup([
    { key: buildRateLimitKey(`${name}-ip`, requestHeaders), limit: 30, windowMs: 15 * 60 * 1000 },
    { key: buildRateLimitKey(name, requestHeaders, email || "unknown"), limit: 5, windowMs: 15 * 60 * 1000 },
  ]);
  return { result, ip };
}

export async function requestPasswordResetAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const email = parseNormalizedEmail(formData.get("email"));
  const { result, ip } = await limitAction("auth-password-reset-request", email);

  if (result.allowed && email) {
    try {
      await requestPasswordReset({ email, locale });
    } catch {
      await recordSecurityEvent({
        action: "auth_password_reset_email_failed",
        entityType: "User",
        metadata: { ip, flow: "request" },
      });
    }
  }

  redirect(`/${locale}/forgot-password?sent=1`);
}

export async function changePasswordAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const user = await getCurrentUser();

  if (!user) {
    redirect(`/${locale}/login?redirectTo=${encodeURIComponent(`/${locale}/account`)}`);
  }

  // Passwords are read as submitted, in the same way the other password forms treat them.
  const result = await changePassword({
    userId: user.id,
    currentPassword: parseOptionalString(formData.get("currentPassword")) ?? "",
    newPassword: parseOptionalString(formData.get("newPassword")) ?? "",
  });

  if (!result.ok) {
    if (result.reason === "wrong_password" || result.reason === "throttled") {
      await recordSecurityEvent({
        action: result.reason === "throttled" ? "auth_throttled" : "auth_failure",
        userId: user.id,
        entityType: "User",
        metadata: { flow: "password_change" },
      });
    }

    redirect(`/${locale}/account?error=${result.reason}`);
  }

  await recordAuditEvent({ userId: user.id, action: "auth.password_changed", entityType: "User", entityId: user.id });
  // The old session is no longer valid, so ask for a fresh sign-in.
  await signOut({ redirectTo: `/${locale}/login?passwordReset=1` });
}

export async function resetPasswordAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const token = parseOptionalString(formData.get("token")) ?? "";
  const password = parseOptionalString(formData.get("password")) ?? "";
  const result = await resetPassword({ token, password });

  if (result.ok) {
    redirect(`/${locale}/login?passwordReset=1`);
  }

  redirect(`/${locale}/reset-password?invalid=1`);
}

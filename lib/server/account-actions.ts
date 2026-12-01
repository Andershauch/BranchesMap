"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { signOut } from "@/auth";
import { recordAuditEvent } from "@/lib/server/audit";
import { getCurrentUser } from "@/lib/server/auth";
import { changePassword } from "@/lib/server/password-change";
import { deleteOwnAccount } from "@/lib/server/self-service-deletion";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { createEmailVerificationRequest, requestPasswordReset, resetPassword, verifyEmailAddress } from "@/lib/server/account-tokens";
import { buildRateLimitKey, consumeDistributedRateLimitGroup, getRateLimitClientIp } from "@/lib/server/rate-limit";
import { parseLocaleValue, parseNormalizedEmail, parseOptionalString, parseSafeRedirectPath } from "@/lib/server/input-validation";
import { prisma } from "@/lib/server/prisma";

async function limitAction(name: string, email: string) {
  const requestHeaders = new Headers(await headers());
  const ip = getRateLimitClientIp(requestHeaders);
  const result = await consumeDistributedRateLimitGroup([
    { key: buildRateLimitKey(`${name}-ip`, requestHeaders), limit: 30, windowMs: 15 * 60 * 1000 },
    { key: buildRateLimitKey(name, requestHeaders, email || "unknown"), limit: 5, windowMs: 15 * 60 * 1000 },
  ]);
  return { result, ip };
}

export async function requestVerificationAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const email = parseNormalizedEmail(formData.get("email"));
  const redirectTo = parseSafeRedirectPath(locale, formData.get("redirectTo"), `/${locale}/follows`);
  const followMunicipality = parseOptionalString(formData.get("followMunicipality")) ?? undefined;
  const { result, ip } = await limitAction("auth-verification-request", email);

  if (result.allowed && email) {
    try {
      await createOrResendVerification({ email, locale, redirectTo, followMunicipality });
    } catch {
      await recordSecurityEvent({
        action: "auth_verification_email_failed",
        entityType: "User",
        metadata: { ip, flow: "resend" },
      });
    }
  }

  redirect(`/${locale}/verify-email?sent=1`);
}

async function createOrResendVerification({
  email,
  locale,
  redirectTo,
  followMunicipality,
}: {
  email: string;
  locale: string;
  redirectTo: string;
  followMunicipality?: string;
}) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, locale: true, emailVerifiedAt: true, isActive: true },
  });
  if (!user || user.emailVerifiedAt || !user.isActive) return;

  await createEmailVerificationRequest({
    userId: user.id,
    email: user.email,
    locale: user.locale || locale,
    redirectTo,
    followMunicipality,
  });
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

export async function confirmEmailAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const token = parseOptionalString(formData.get("token")) ?? "";
  const redirectTo = parseSafeRedirectPath(locale, formData.get("redirectTo"), `/${locale}/follows`);
  const followMunicipality = parseOptionalString(formData.get("followMunicipality"));
  const password = parseOptionalString(formData.get("password")) ?? "";
  const verified = await verifyEmailAddress({ token, password });

  if (!verified.ok) {
    if (verified.reason === "weak_password") {
      const retry = new URLSearchParams({ token, redirectTo, error: "weak_password" });
      if (followMunicipality) retry.set("followMunicipality", followMunicipality);
      redirect(`/${locale}/verify-email/confirm?${retry.toString()}`);
    }

    redirect(`/${locale}/verify-email?invalid=1`);
  }

  await recordSecurityEvent({
    action: "auth_email_verified",
    entityType: "User",
    metadata: { userId: verified.user.id },
  });
  const loginUrl = new URL(`/${locale}/login`, "https://local.invalid");
  loginUrl.searchParams.set("verified", "1");
  loginUrl.searchParams.set("redirectTo", redirectTo);
  if (followMunicipality) loginUrl.searchParams.set("followMunicipality", followMunicipality);
  redirect(`${loginUrl.pathname}${loginUrl.search}`);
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

export async function deleteAccountAction(formData: FormData) {
  const locale = parseLocaleValue(formData.get("locale"));
  const user = await getCurrentUser();

  if (!user) {
    redirect(`/${locale}/login?redirectTo=${encodeURIComponent(`/${locale}/account`)}`);
  }

  if (formData.get("confirmDeletion") !== "yes") {
    redirect(`/${locale}/account?deleteError=unconfirmed`);
  }

  const result = await deleteOwnAccount({
    userId: user.id,
    password: parseOptionalString(formData.get("deletePassword")) ?? "",
  });

  if (!result.ok) {
    if (result.reason !== "not_allowed") {
      await recordSecurityEvent({
        action: result.reason === "throttled" ? "auth_throttled" : "auth_failure",
        userId: user.id,
        entityType: "User",
        metadata: { flow: "account_deletion" },
      });
    }

    redirect(`/${locale}/account?deleteError=${result.reason}`);
  }

  // Deliberately without identifiers: it only records that a deletion happened.
  await recordAuditEvent({ action: "account.self_deleted", entityType: "User" });
  await signOut({ redirectTo: `/${locale}/login?accountDeleted=1` });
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

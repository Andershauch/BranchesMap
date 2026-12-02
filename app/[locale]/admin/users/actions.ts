"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { signOut } from "@/auth";
import { recordAuditEvent } from "@/lib/server/audit";
import { getCurrentSuperAdminUser } from "@/lib/server/auth";
import { requireSuperAdminAuth } from "@/lib/server/admin-auth";
import {
  isRecordId,
  parseEnumValue,
  parseLocaleValue,
  parseNormalizedEmail,
  parseOptionalString,
} from "@/lib/server/input-validation";
import {
  updateUserActiveState,
  updateUserAdminRole,
} from "@/lib/server/users";
import { createUserInvitation, revokeUserInvitation } from "@/lib/server/user-invitations";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { transferSuperAdmin } from "@/lib/server/superadmin-transfer";

function buildParams(input: {
  query: string;
  page: string;
  saved?: boolean;
  created?: boolean;
  revoked?: boolean;
  error?: string;
}) {
  const params = new URLSearchParams();
  if (input.query) params.set("q", input.query);
  if (input.page && input.page !== "1") params.set("page", input.page);
  if (input.saved) params.set("saved", "1");
  if (input.created) params.set("created", "1");
  if (input.revoked) params.set("revoked", "1");
  if (input.error) params.set("error", input.error);
  return params;
}

export async function createUserInvitationAction(formData: FormData) {
  await requireSuperAdminAuth();

  const adminUser = await getCurrentSuperAdminUser();
  const pageLocaleValue = formData.get("pageLocale");
  const email = parseNormalizedEmail(formData.get("email"));
  const name = parseOptionalString(formData.get("name"));
  const locale = parseOptionalString(formData.get("locale")) ?? "da";
  const role = parseEnumValue(formData.get("role"), ["user", "admin"] as const, "user") as "user" | "admin";
  const queryValue = formData.get("query");
  const pageValue = formData.get("page");

  if (typeof pageLocaleValue !== "string" || !pageLocaleValue) {
    throw new Error("Valid page locale is required.");
  }

  const query = typeof queryValue === "string" ? queryValue : "";
  const page = typeof pageValue === "string" ? pageValue : "1";

  if (!email) {
    const params = buildParams({
      query,
      page,
      error: "missing_email",
    });
    redirect(`/${pageLocaleValue}/admin/users?${params.toString()}`);
  }

  let failure: "email_taken" | "invite_failed" | null = null;

  try {
    const result = await createUserInvitation({
      email,
      name: name ?? undefined,
      locale,
      role,
      invitedByUserId: adminUser?.id ?? "",
    });

    if (result.ok) {
      await recordAuditEvent({
        userId: adminUser?.id ?? null,
        action: "admin.user_invited",
        entityType: "UserInvitation",
        entityId: result.invitation.id,
        metadata: {
          email,
          role,
          locale,
        },
      });
    } else {
      failure = "email_taken";
    }
  } catch (error) {
    console.error("Failed to send user invitation.", error);
    failure = "invite_failed";
  }

  if (failure) {
    const params = buildParams({ query, page, error: failure });
    redirect(`/${pageLocaleValue}/admin/users?${params.toString()}`);
  }

  revalidatePath(`/${pageLocaleValue}/admin`);
  revalidatePath(`/${pageLocaleValue}/admin/users`);

  const params = buildParams({
    query,
    page,
    created: true,
  });
  redirect(`/${pageLocaleValue}/admin/users?${params.toString()}`);
}

export async function revokeUserInvitationAction(formData: FormData) {
  await requireSuperAdminAuth();

  const adminUser = await getCurrentSuperAdminUser();
  const pageLocale = parseLocaleValue(formData.get("pageLocale"));
  const invitationId = parseOptionalString(formData.get("invitationId")) ?? "";
  const query = parseOptionalString(formData.get("query")) ?? "";
  const page = parseOptionalString(formData.get("page")) ?? "1";
  const result = isRecordId(invitationId) ? await revokeUserInvitation(invitationId) : { ok: false as const };

  if (result.ok) {
    await recordAuditEvent({
      userId: adminUser?.id ?? null,
      action: "admin.invitation_revoked",
      entityType: "UserInvitation",
      entityId: result.invitation.id,
      metadata: { email: result.invitation.email, role: result.invitation.role },
    });
    revalidatePath(`/${pageLocale}/admin/users`);
  }

  const params = buildParams({ query, page, ...(result.ok ? { revoked: true } : { error: "revoke_failed" }) });
  redirect(`/${pageLocale}/admin/users?${params.toString()}`);
}

export async function transferSuperAdminAction(formData: FormData) {
  await requireSuperAdminAuth();

  const adminUser = await getCurrentSuperAdminUser();
  const pageLocale = parseLocaleValue(formData.get("pageLocale"));
  const targetUserId = parseOptionalString(formData.get("targetUserId")) ?? "";
  const failurePath = (code: string) =>
    `/${pageLocale}/admin/users?${buildParams({ query: "", page: "1", error: code }).toString()}`;

  if (!adminUser || formData.get("confirmTransfer") !== "yes") {
    redirect(failurePath("transfer_unconfirmed"));
  }

  const result = isRecordId(targetUserId)
    ? await transferSuperAdmin({
        actorUserId: adminUser.id,
        targetUserId,
        password: parseOptionalString(formData.get("transferPassword")) ?? "",
      })
    : { ok: false as const, reason: "ineligible" as const };

  if (!result.ok) {
    if (result.reason !== "ineligible") {
      await recordSecurityEvent({
        action: result.reason === "throttled" ? "auth_throttled" : "auth_failure",
        userId: adminUser.id,
        entityType: "User",
        metadata: { flow: "superadmin_transfer" },
      });
    }

    redirect(failurePath(`transfer_${result.reason}`));
  }

  await recordAuditEvent({
    userId: adminUser.id,
    action: "admin.superadmin_transferred",
    entityType: "User",
    entityId: targetUserId,
  });
  // The former superadmin's session is no longer valid.
  await signOut({ redirectTo: `/${pageLocale}/login?superadminTransferred=1` });
}

export async function updateUserRoleAction(formData: FormData) {
  await requireSuperAdminAuth();

  const adminUser = await getCurrentSuperAdminUser();
  const pageLocaleValue = formData.get("pageLocale");
  const targetUserId = formData.get("targetUserId");
  const intent = formData.get("intent");
  const queryValue = formData.get("query");
  const pageValue = formData.get("page");

  if (typeof pageLocaleValue !== "string" || !pageLocaleValue) {
    throw new Error("Valid page locale is required.");
  }

  if (typeof targetUserId !== "string" || !targetUserId) {
    throw new Error("Target user is required.");
  }

  if (intent !== "promote-admin" && intent !== "demote-admin") {
    throw new Error("Valid user role action is required.");
  }

  const query = typeof queryValue === "string" ? queryValue : "";
  const page = typeof pageValue === "string" ? pageValue : "1";

  try {
    const result = await updateUserAdminRole({
      actorUserId: adminUser?.id ?? "",
      targetUserId,
      makeAdmin: intent === "promote-admin",
    });

    if (result.updated) {
      await recordAuditEvent({
        userId: adminUser?.id ?? null,
        action: result.nextRole === "admin" ? "admin.user_promoted" : "admin.user_demoted",
        entityType: "User",
        entityId: result.user.id,
        metadata: {
          email: result.user.email,
          previousRole: result.previousRole,
          nextRole: result.nextRole,
        },
      });
    }
  } catch (error) {
    console.error("Failed to update user role.", error);
    const params = buildParams({ query, page, error: "role_failed" });
    redirect(`/${pageLocaleValue}/admin/users?${params.toString()}`);
  }

  revalidatePath(`/${pageLocaleValue}/admin`);
  revalidatePath(`/${pageLocaleValue}/admin/users`);

  const params = buildParams({
    query,
    page,
    saved: true,
  });
  redirect(`/${pageLocaleValue}/admin/users?${params.toString()}`);
}

export async function updateUserActiveStateAction(formData: FormData) {
  await requireSuperAdminAuth();

  const adminUser = await getCurrentSuperAdminUser();
  const pageLocaleValue = formData.get("pageLocale");
  const targetUserId = formData.get("targetUserId");
  const intent = formData.get("intent");
  const queryValue = formData.get("query");
  const pageValue = formData.get("page");

  if (typeof pageLocaleValue !== "string" || !pageLocaleValue) {
    throw new Error("Valid page locale is required.");
  }

  if (typeof targetUserId !== "string" || !targetUserId) {
    throw new Error("Target user is required.");
  }

  if (intent !== "deactivate-user" && intent !== "reactivate-user") {
    throw new Error("Valid user state action is required.");
  }

  const query = typeof queryValue === "string" ? queryValue : "";
  const page = typeof pageValue === "string" ? pageValue : "1";

  try {
    const result = await updateUserActiveState({
      actorUserId: adminUser?.id ?? "",
      targetUserId,
      isActive: intent === "reactivate-user",
    });

    if (result.updated) {
      await recordAuditEvent({
        userId: adminUser?.id ?? null,
        action: result.nextIsActive ? "admin.user_reactivated" : "admin.user_deactivated",
        entityType: "User",
        entityId: result.user.id,
        metadata: {
          email: result.user.email,
          previousIsActive: result.previousIsActive,
          nextIsActive: result.nextIsActive,
        },
      });
    }
  } catch (error) {
    console.error("Failed to update user status.", error);
    const params = buildParams({ query, page, error: "status_failed" });
    redirect(`/${pageLocaleValue}/admin/users?${params.toString()}`);
  }

  revalidatePath(`/${pageLocaleValue}/admin`);
  revalidatePath(`/${pageLocaleValue}/admin/users`);

  const params = buildParams({
    query,
    page,
    saved: true,
  });
  redirect(`/${pageLocaleValue}/admin/users?${params.toString()}`);
}

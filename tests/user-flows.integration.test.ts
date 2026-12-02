import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import assert from "node:assert/strict";

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === "1";
const fixture = `ci-${randomUUID()}`;
const fixtureEmails = [
  `superadmin-${fixture}@example.test`,
  `second-superadmin-${fixture}@example.test`,
  `member-${fixture}@example.test`,
  `invited-${fixture}@example.test`,
  `hijack-${fixture}@example.test`,
  `leaving-${fixture}@example.test`,
  `xleaving-${fixture}@example.test`,
  `pending-${fixture}@example.test`,
  `account-${fixture}@example.test`,
  `revoked-${fixture}@example.test`,
  `stale-${fixture}@example.test`,
  `recent-${fixture}@example.test`,
  `waiting-${fixture}@example.test`,
  `old-admin-${fixture}@example.test`,
];

function assertSafeIntegrationDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(databaseUrl, "DATABASE_URL must be set when database integration tests are enabled");

  const url = new URL(databaseUrl);
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(url.hostname), "integration tests may only use a local database");
  assert.equal(url.pathname, "/branches_map_ci", "integration tests may only use the disposable branches_map_ci database");
}

let cleanup: (() => Promise<void>) | undefined;

after(async () => cleanup?.());

test("database-backed account and invitation flows", { skip: !enabled }, async () => {
  assertSafeIntegrationDatabase();
  const [{ prisma }, users, invitations, accountTokens] = await Promise.all([
    import("@/lib/server/prisma"),
    import("@/lib/server/users"),
    import("@/lib/server/user-invitations"),
    import("@/lib/server/account-tokens"),
  ]);
  const { pruneExpiredUserActionTokens } = await import("@/lib/server/action-token-maintenance");
  const { authorizeCredentials } = await import("@/lib/server/credentials-auth");
  cleanup = async () => {
    await prisma.user.deleteMany({ where: { email: { in: fixtureEmails } } });
    await prisma.$disconnect();
  };

  assert.equal(await prisma.user.count({ where: { role: "superadmin" } }), 0, "CI database must start without a superadmin");

  const [superadminEmail, secondSuperadminEmail, memberEmail, invitedEmail, hijackEmail] = fixtureEmails;
  assert.ok(superadminEmail && secondSuperadminEmail && memberEmail && invitedEmail && hijackEmail);

  const setup = await users.createInitialSuperAdmin({
    email: ` ${superadminEmail.toUpperCase()} `,
    password: "integration-superadmin-password",
    name: "CI Superadmin",
    locale: "da",
  });
  assert.equal(setup.ok, true);
  assert.equal(setup.user.email, superadminEmail);
  assert.equal(setup.user.role, "superadmin");

  const secondSetup = await users.createInitialSuperAdmin({
    email: secondSuperadminEmail,
    password: "integration-superadmin-password",
    locale: "da",
  });
  assert.deepEqual(secondSetup, { ok: false, reason: "already_configured" });

  const registration = await users.registerUser({
    email: ` ${memberEmail.toUpperCase()} `,
    name: "CI Member",
    locale: "da",
  });
  assert.equal(registration.ok, true);
  assert.equal(registration.user.email, memberEmail);
  assert.equal(registration.user.role, "user");
  assert.equal(registration.user.passwordHash, null, "registration stores no password");
  assert.deepEqual(await users.authenticateUser({ email: memberEmail, password: "integration-member-password" }), {
    ok: false,
    reason: "invalid_credentials",
  });

  let verificationUrl: string | undefined;
  await accountTokens.createEmailVerificationRequest({
    userId: registration.user.id,
    email: registration.user.email,
    locale: "da",
    sendEmail: async ({ verificationUrl: url }) => { verificationUrl = url; },
  });
  assert.ok(verificationUrl);
  const verificationToken = new URL(verificationUrl).searchParams.get("token");
  assert.ok(verificationToken);
  const storedVerification = await prisma.userActionToken.findFirst({ where: { userId: registration.user.id, purpose: "email_verification" } });
  assert.ok(storedVerification);
  assert.notEqual(storedVerification.tokenHash, verificationToken, "database stores only a hash of the verification token");
  assert.deepEqual(await accountTokens.verifyEmailAddress({ token: verificationToken, password: "short" }), {
    ok: false,
    reason: "weak_password",
  });
  const verification = { token: verificationToken, password: "integration-member-password" };
  assert.equal((await accountTokens.verifyEmailAddress(verification)).ok, true);
  assert.equal((await accountTokens.verifyEmailAddress(verification)).ok, false, "verification token is single-use");
  assert.equal((await users.authenticateUser({ email: ` ${memberEmail.toUpperCase()} `, password: "integration-member-password" })).ok, true);

  let resetUrl: string | undefined;
  await accountTokens.requestPasswordReset({
    email: memberEmail,
    locale: "da",
    sendEmail: async ({ resetUrl: url }) => { resetUrl = url; },
  });
  assert.ok(resetUrl);
  const resetToken = new URL(resetUrl).searchParams.get("token");
  assert.ok(resetToken);
  const beforeReset = await prisma.user.findUniqueOrThrow({ where: { id: registration.user.id }, select: { sessionVersion: true } });
  const storedReset = await prisma.userActionToken.findFirst({ where: { userId: registration.user.id, purpose: "password_reset" } });
  assert.ok(storedReset);
  assert.notEqual(storedReset.tokenHash, resetToken, "database stores only a hash of the reset token");
  assert.deepEqual(await accountTokens.resetPassword({ token: resetToken, password: "integration-member-password-reset" }), { ok: true });
  assert.deepEqual(await accountTokens.resetPassword({ token: resetToken, password: "integration-member-password-reset" }), { ok: false, reason: "invalid_token" });
  const afterReset = await prisma.user.findUniqueOrThrow({ where: { id: registration.user.id }, select: { sessionVersion: true } });
  assert.equal(afterReset.sessionVersion, beforeReset.sessionVersion + 1);
  assert.equal((await users.authenticateUser({ email: memberEmail, password: "integration-member-password" })).ok, false);
  assert.equal((await users.authenticateUser({ email: memberEmail, password: "integration-member-password-reset" })).ok, true);

  let inviteUrl: string | undefined;
  const invitation = await invitations.createUserInvitation({
    email: invitedEmail,
    name: "CI Invited Admin",
    locale: "da",
    role: "admin",
    invitedByUserId: setup.user.id,
    sendEmail: async ({ inviteUrl: url }) => {
      inviteUrl = url;
    },
  });
  assert.equal(invitation.ok, true);
  assert.ok(inviteUrl);

  const token = new URL(inviteUrl).pathname.split("/").at(-1);
  assert.ok(token);
  assert.notEqual(invitation.invitation.tokenHash, token, "database stores only a hash of the invitation token");
  assert.equal((await invitations.getUserInvitationByToken(token))?.email, invitedEmail);

  const accepted = await invitations.acceptUserInvitation({ token, password: "integration-invited-password" });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.user.email, invitedEmail);
  assert.equal(accepted.user.role, "admin");
  assert.equal(await invitations.getUserInvitationByToken(token), null);
  assert.deepEqual(await invitations.acceptUserInvitation({ token, password: "integration-invited-password" }), {
    ok: false,
    reason: "invalid_invitation",
  });
  assert.equal((await users.authenticateUser({ email: invitedEmail, password: "integration-invited-password" })).ok, true);

  // An account someone else prepared with their own password must not keep that password.
  const { hashPassword } = await import("@/lib/server/password");
  const preparedAccount = await prisma.user.create({
    data: { email: hijackEmail, passwordHash: hashPassword("stranger-chosen-password"), locale: "da" },
  });
  assert.deepEqual(await users.authenticateUser({ email: hijackEmail, password: "stranger-chosen-password" }), {
    ok: false,
    reason: "email_not_verified",
  });
  let ownerUrl: string | undefined;
  await accountTokens.createEmailVerificationRequest({
    userId: preparedAccount.id,
    email: hijackEmail,
    locale: "da",
    sendEmail: async ({ verificationUrl: url }) => { ownerUrl = url; },
  });
  assert.ok(ownerUrl);
  const ownerToken = new URL(ownerUrl).searchParams.get("token");
  assert.ok(ownerToken);
  assert.equal((await accountTokens.verifyEmailAddress({ token: ownerToken, password: "mailbox-owner-password" })).ok, true);
  assert.equal((await users.authenticateUser({ email: hijackEmail, password: "stranger-chosen-password" })).ok, false);
  assert.equal((await users.authenticateUser({ email: hijackEmail, password: "mailbox-owner-password" })).ok, true);

  // Account state is only revealed together with the correct password.
  await prisma.user.update({ where: { id: preparedAccount.id }, data: { isActive: false } });
  assert.deepEqual(await users.authenticateUser({ email: hijackEmail, password: "wrong-password" }), {
    ok: false,
    reason: "invalid_credentials",
  });
  assert.deepEqual(await users.authenticateUser({ email: hijackEmail, password: "mailbox-owner-password" }), {
    ok: false,
    reason: "deactivated_account",
  });
  await prisma.user.update({ where: { id: preparedAccount.id }, data: { isActive: true } });

  // The credentials path throttles by itself, also when the login form is bypassed.
  const clientHeaders = new Headers({ "x-forwarded-for": `test-client-${fixture}` });
  const attempt = (password: string, headers = clientHeaders) =>
    authorizeCredentials({ email: hijackEmail, password, headers });
  assert.equal(
    await attempt("mailbox-owner-password", new Headers({ cookie: "jobvej_kiosk=1" })),
    null,
    "no sign-in on a kiosk",
  );
  assert.equal((await attempt("mailbox-owner-password"))?.email, hijackEmail);
  for (let guess = 0; guess < 9; guess += 1) {
    assert.equal(await attempt(`wrong-password-${guess}`), null);
  }
  assert.equal(await attempt("mailbox-owner-password"), null, "attempt 11 is rejected even with the right password");
  await prisma.rateLimitBucket.deleteMany({ where: { key: { contains: fixture } } });

  // Deleting a person removes the address from the database and leaves similar addresses alone.
  const { deleteAccountData, planAccountDeletion } = await import("@/lib/server/account-deletion");
  const [leavingEmail, neighbourEmail, pendingEmail, accountEmail, revokedEmail] = fixtureEmails.slice(5);
  assert.ok(leavingEmail && neighbourEmail && pendingEmail);
  const leaving = await prisma.user.create({ data: { email: leavingEmail, locale: "da" } });
  const logged = async (
    label: string,
    data: { userId?: string; entityType: string; entityId?: string; metadata: Record<string, string> },
  ) => (await prisma.auditEvent.create({ data: { ...data, action: `security.${label}-${fixture}` } })).id;
  const failureId = await logged("failure", { entityType: "User", metadata: { email: leavingEmail, ip: "192.0.2.1", flow: "login" } });
  const loginId = await logged("login", { userId: leaving.id, entityType: "User", entityId: leaving.id, metadata: { locale: "da" } });
  const verifiedId = await logged("verified", { entityType: "User", metadata: { userId: leaving.id } });
  const neighbourId = await logged("neighbour", { entityType: "User", metadata: { email: neighbourEmail, ip: "192.0.2.2" } });
  const inOneHour = new Date(Date.now() + 60 * 60 * 1000);
  const bucketKey = (email: string) => `auth-login:${email}:192.0.2.1`;
  await prisma.rateLimitBucket.createMany({
    data: [leavingEmail, neighbourEmail].map((email) => ({ key: bucketKey(email), count: 1, resetAt: inOneHour })),
  });
  await prisma.userInvitation.create({
    data: { email: leavingEmail, tokenHash: `leaving-${fixture}`, invitedByUserId: setup.user.id, expiresAt: inOneHour },
  });

  const plan = await planAccountDeletion({ email: ` ${leavingEmail.toUpperCase()} ` });
  assert.equal(plan.impact.auditEventsRedacted, 3);
  assert.equal(plan.impact.invitationsToAddressDeleted, 1);
  assert.equal(plan.impact.rateLimitBucketsDeleted, 1);
  assert.equal(await prisma.user.count({ where: { id: leaving.id } }), 1, "planning deletes nothing");

  assert.deepEqual(await deleteAccountData({ email: leavingEmail }), {
    userDeleted: true,
    invitationsToAddressDeleted: 1,
    auditEventsRedacted: 3,
    rateLimitBucketsDeleted: 1,
  });
  assert.equal(await prisma.user.count({ where: { email: leavingEmail } }), 0);
  assert.equal(await prisma.userInvitation.count({ where: { email: leavingEmail } }), 0);
  assert.equal(await prisma.rateLimitBucket.count({ where: { key: bucketKey(leavingEmail) } }), 0);
  assert.equal(await prisma.rateLimitBucket.count({ where: { key: bucketKey(neighbourEmail) } }), 1);
  const redacted = await prisma.auditEvent.findMany({ where: { id: { in: [failureId, loginId, verifiedId] } } });
  assert.equal(redacted.length, 3, "log rows are kept");
  for (const event of redacted) {
    assert.equal(event.userId, null);
    assert.equal(event.entityId, null);
    const stored = JSON.stringify(event.metadata);
    assert.ok(!stored.includes(leavingEmail) && !stored.includes(leaving.id) && !stored.includes("192.0.2.1"));
  }
  assert.deepEqual((await prisma.auditEvent.findUniqueOrThrow({ where: { id: neighbourId } })).metadata, {
    email: neighbourEmail,
    ip: "192.0.2.2",
  });

  // Someone who was only invited can be deleted too.
  const pending = await prisma.userInvitation.create({
    data: { email: pendingEmail, tokenHash: `pending-${fixture}`, invitedByUserId: setup.user.id, expiresAt: inOneHour },
  });
  const inviteLogId = await logged("invited", {
    userId: setup.user.id,
    entityType: "UserInvitation",
    entityId: pending.id,
    metadata: { email: pendingEmail, role: "user" },
  });
  assert.equal((await deleteAccountData({ email: pendingEmail })).userDeleted, false);
  assert.equal(await prisma.userInvitation.count({ where: { id: pending.id } }), 0);
  const inviteLog = await prisma.auditEvent.findUniqueOrThrow({ where: { id: inviteLogId } });
  assert.deepEqual(inviteLog.metadata, { role: "user" });
  assert.equal(inviteLog.userId, setup.user.id, "the inviting administrator stays on the log row");

  // A pending invitation can be listed and revoked, after which its link is dead.
  assert.ok(accountEmail && revokedEmail);
  let revokedUrl: string | undefined;
  const toRevoke = await invitations.createUserInvitation({
    email: revokedEmail,
    locale: "da",
    role: "user",
    invitedByUserId: setup.user.id,
    sendEmail: async ({ inviteUrl: url }) => { revokedUrl = url; },
  });
  assert.equal(toRevoke.ok, true);
  const revokedToken = new URL(revokedUrl!).pathname.split("/").at(-1)!;
  const pendingList = await invitations.listPendingInvitations();
  assert.ok(pendingList.rows.some((row) => row.email === revokedEmail && !row.isExpired));
  assert.ok(!pendingList.rows.some((row) => row.email === invitedEmail), "accepted invitations are not pending");
  assert.equal((await invitations.revokeUserInvitation(toRevoke.invitation.id)).ok, true);
  assert.equal(await invitations.getUserInvitationByToken(revokedToken), null);
  assert.equal((await invitations.revokeUserInvitation(toRevoke.invitation.id)).ok, false);
  const acceptedRow = await prisma.userInvitation.findFirstOrThrow({ where: { email: invitedEmail } });
  assert.equal((await invitations.revokeUserInvitation(acceptedRow.id)).ok, false, "accepted invitations are kept");

  // Role counts cover every account.
  const roleCounts = await users.countUsersByRole();
  assert.equal(roleCounts.total, await prisma.user.count());
  assert.equal(roleCounts.admin, await prisma.user.count({ where: { role: "admin" } }));
  assert.equal(roleCounts.superadmin, 1);

  // A signed-in user can change the password, which ends other sessions and reset links.
  const { changePassword } = await import("@/lib/server/password-change");
  const holder = await prisma.user.create({
    data: { email: accountEmail, passwordHash: hashPassword("current-password-2026"), emailVerifiedAt: new Date() },
  });
  await prisma.userActionToken.create({
    data: { userId: holder.id, purpose: "password_reset", tokenHash: `reset-${fixture}`, expiresAt: new Date(Date.now() + 60_000) },
  });
  const change = (currentPassword: string, newPassword: string) =>
    changePassword({ userId: holder.id, currentPassword, newPassword });
  assert.deepEqual(await change("not-the-password", "a-new-password-2026"), { ok: false, reason: "wrong_password" });
  assert.deepEqual(await change("current-password-2026", "short"), { ok: false, reason: "weak_password" });
  assert.deepEqual(await change("current-password-2026", "current-password-2026"), { ok: false, reason: "same_password" });
  assert.deepEqual(await change("current-password-2026", "a-new-password-2026"), { ok: true });
  const changed = await prisma.user.findUniqueOrThrow({ where: { id: holder.id } });
  assert.equal(changed.sessionVersion, holder.sessionVersion + 1);
  assert.equal((await users.authenticateUser({ email: accountEmail, password: "current-password-2026" })).ok, false);
  assert.equal((await users.authenticateUser({ email: accountEmail, password: "a-new-password-2026" })).ok, true);
  assert.equal(await prisma.userActionToken.count({ where: { userId: holder.id, consumedAt: null } }), 0);
  assert.deepEqual(await change("wrong-again", "yet-another-password"), { ok: false, reason: "wrong_password" });
  assert.deepEqual(await change("a-new-password-2026", "yet-another-password"), { ok: false, reason: "throttled" }, "attempt 6 is rejected");
  await prisma.rateLimitBucket.deleteMany({ where: { key: `auth-password-change:${holder.id}` } });

  // Citizens can delete their own account with their password; administrators cannot.
  const { deleteOwnAccount } = await import("@/lib/server/self-service-deletion");
  assert.deepEqual(await deleteOwnAccount({ userId: holder.id, password: "not-the-password" }), {
    ok: false,
    reason: "wrong_password",
  });
  assert.deepEqual(await deleteOwnAccount({ userId: accepted.user.id, password: "integration-invited-password" }), {
    ok: false,
    reason: "not_allowed",
  });
  assert.equal(await prisma.user.count({ where: { id: { in: [holder.id, accepted.user.id] } } }), 2);
  assert.deepEqual(await deleteOwnAccount({ userId: holder.id, password: "a-new-password-2026" }), { ok: true });
  assert.equal(await prisma.user.count({ where: { id: holder.id } }), 0);
  await prisma.rateLimitBucket.deleteMany({ where: { key: { startsWith: "auth-account-delete:" } } });

  // The superadmin role moves to another administrator, and there is always exactly one.
  const { transferSuperAdmin, listSuperAdminCandidates } = await import("@/lib/server/superadmin-transfer");
  const superadminCount = () => prisma.user.count({ where: { role: "superadmin" } });
  assert.ok((await listSuperAdminCandidates()).some((candidate) => candidate.id === accepted.user.id));
  const transfer = (targetUserId: string, password = "integration-superadmin-password") =>
    transferSuperAdmin({ actorUserId: setup.user.id, targetUserId, password });
  assert.deepEqual(await transfer(accepted.user.id, "not-the-password"), { ok: false, reason: "wrong_password" });
  assert.deepEqual(await transfer(registration.user.id), { ok: false, reason: "ineligible" });
  assert.deepEqual(await transfer(setup.user.id), { ok: false, reason: "ineligible" }, "not to oneself");
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: setup.user.id } })).role, "superadmin", "a failed transfer changes nothing");
  const before = await prisma.user.findMany({ where: { id: { in: [setup.user.id, accepted.user.id] } }, orderBy: { id: "asc" } });
  assert.deepEqual(await transfer(accepted.user.id), { ok: true });
  const afterTransfer = await prisma.user.findMany({ where: { id: { in: [setup.user.id, accepted.user.id] } }, orderBy: { id: "asc" } });
  assert.equal(afterTransfer.find((row) => row.id === accepted.user.id)?.role, "superadmin");
  assert.equal(afterTransfer.find((row) => row.id === setup.user.id)?.role, "admin");
  assert.deepEqual(afterTransfer.map((row) => row.sessionVersion), before.map((row) => row.sessionVersion + 1));
  assert.equal(await superadminCount(), 1);
  assert.deepEqual(await transfer(accepted.user.id), { ok: false, reason: "wrong_password" }, "the former superadmin cannot transfer");
  assert.equal(await superadminCount(), 1);
  await prisma.rateLimitBucket.deleteMany({ where: { key: { startsWith: "auth-superadmin-transfer:" } } });

  // The starting municipality is stored once and can be changed.
  const { getStartMunicipalitySlug, saveStartMunicipalitySlug } = await import("@/lib/server/app-settings");
  await prisma.appSetting.deleteMany({ where: { key: "start_municipality" } });
  assert.equal(await getStartMunicipalitySlug(), null, "unset until an administrator chooses");
  await saveStartMunicipalitySlug("koge");
  await saveStartMunicipalitySlug("soro");
  assert.equal((await prisma.appSetting.findUniqueOrThrow({ where: { key: "start_municipality" } })).value, "soro");
  assert.equal(await prisma.appSetting.count({ where: { key: "start_municipality" } }), 1);
  await prisma.appSetting.deleteMany({ where: { key: "start_municipality" } });

  // A saved start view is stored once, read back, and can be cleared.
  const { clearStartView, getStartView, saveStartView } = await import("@/lib/server/app-settings");
  await clearStartView();
  assert.equal(await getStartView(), null);
  await saveStartView({ slug: "halsnaes", x: 410.5, y: 320, zoomFactor: 1.2 });
  await saveStartView({ slug: "halsnaes", x: 420, y: 330, zoomFactor: 1.5 });
  assert.deepEqual(await getStartView(), { slug: "halsnaes", x: 420, y: 330, zoomFactor: 1.5 });
  assert.equal(await prisma.appSetting.count({ where: { key: "start_view" } }), 1);
  await prisma.appSetting.update({ where: { key: "start_view" }, data: { value: "{broken" } });
  assert.equal(await getStartView(), null, "a damaged value is ignored instead of breaking the page");
  await clearStartView();
  assert.equal(await prisma.appSetting.count({ where: { key: "start_view" } }), 0);

  // The import status follows the last completed run, not the last attempt.
  const { getJobindsatsImportStatus } = await import("@/lib/server/import-status");
  const statusNow = new Date("2026-12-02T12:00:00.000Z");
  const hoursBefore = (hours: number) => new Date(statusNow.getTime() - hours * 60 * 60 * 1000);
  const importRuns = await prisma.$transaction([
    prisma.importRun.create({ data: { source: "jobindsats", status: "completed", period: "2026M10", startedAt: hoursBefore(100), finishedAt: hoursBefore(99) } }),
    prisma.importRun.create({ data: { source: "jobindsats", status: "failed", period: "2026M10", startedAt: hoursBefore(5), finishedAt: hoursBefore(5), errorMessage: "ci" } }),
  ]);
  const staleStatus = await getJobindsatsImportStatus({ now: statusNow });
  assert.equal(staleStatus.freshness, "stale");
  assert.equal(staleStatus.lastRunStatus, "failed");
  assert.equal(staleStatus.lastCompletedAt?.getTime(), hoursBefore(99).getTime());
  const recovered = await prisma.importRun.create({
    data: { source: "jobindsats", status: "completed", period: "2026M10", startedAt: hoursBefore(2), finishedAt: hoursBefore(1) },
  });
  assert.equal((await getJobindsatsImportStatus({ now: statusNow })).freshness, "ok");
  await prisma.importRun.deleteMany({ where: { id: { in: [...importRuns.map((run) => run.id), recovered.id] } } });

  const retentionNow = new Date("2026-10-02T12:00:00.000Z");
  const oldTokenHash = `old-${fixture}`;
  const freshTokenHash = `fresh-${fixture}`;
  await prisma.userActionToken.createMany({
    data: [
      { userId: setup.user.id, purpose: "email_verification", tokenHash: oldTokenHash, expiresAt: new Date("2026-08-01T00:00:00.000Z") },
      { userId: setup.user.id, purpose: "email_verification", tokenHash: freshTokenHash, expiresAt: new Date("2026-10-03T00:00:00.000Z") },
    ],
  });
  const cleanupResult = await pruneExpiredUserActionTokens({ now: retentionNow });
  assert.equal(cleanupResult.deleted, 1);
  assert.equal(await prisma.userActionToken.count({ where: { tokenHash: oldTokenHash } }), 0);
  assert.equal(await prisma.userActionToken.count({ where: { tokenHash: freshTokenHash } }), 1);

  const { pruneExpiredData } = await import("@/lib/server/data-retention");
  const daysBefore = (days: number) => new Date(retentionNow.getTime() - days * 24 * 60 * 60 * 1000);
  const oldLog = await prisma.auditEvent.create({ data: { action: `old-${fixture}`, createdAt: daysBefore(181) } });
  const recentLog = await prisma.auditEvent.create({ data: { action: `recent-${fixture}`, createdAt: daysBefore(179) } });
  const bucketKeys = [`closed-${fixture}`, `open-${fixture}`];
  await prisma.rateLimitBucket.createMany({
    data: [
      { key: `closed-${fixture}`, count: 1, resetAt: daysBefore(1) },
      { key: `open-${fixture}`, count: 1, resetAt: daysBefore(-1) },
    ],
  });
  const invite = (label: string, expiredDaysAgo: number, acceptedAt?: Date) => ({
    email: pendingEmail,
    tokenHash: `${label}-${fixture}`,
    invitedByUserId: setup.user.id,
    expiresAt: daysBefore(expiredDaysAgo),
    acceptedAt,
  });
  await prisma.userInvitation.createMany({
    data: [invite("stale", 31), invite("recently-expired", 29), invite("accepted", 31, daysBefore(32))],
  });
  const [staleEmail, recentEmail, waitingEmail, oldAdminEmail] = fixtureEmails.slice(10);
  assert.ok(staleEmail && recentEmail && waitingEmail && oldAdminEmail);
  const unconfirmed = (email: string, createdDaysAgo: number, role: "user" | "admin" = "user") =>
    prisma.user.create({ data: { email, role, createdAt: daysBefore(createdDaysAgo) } });
  const stale = await unconfirmed(staleEmail, 31);
  await unconfirmed(recentEmail, 29);
  const waiting = await unconfirmed(waitingEmail, 40);
  await unconfirmed(oldAdminEmail, 40, "admin");
  await prisma.userActionToken.create({
    data: { userId: waiting.id, purpose: "email_verification", tokenHash: `waiting-${fixture}`, expiresAt: new Date(retentionNow.getTime() + 60 * 60 * 1000) },
  });
  await prisma.auditEvent.create({ data: { action: `security.stale-${fixture}`, entityType: "User", metadata: { email: staleEmail } } });
  const unconfirmedLeft = () => prisma.user.count({ where: { email: { in: [staleEmail, recentEmail, waitingEmail, oldAdminEmail] } } });
  const remaining = async () => ({
    logs: await prisma.auditEvent.count({ where: { id: { in: [oldLog.id, recentLog.id] } } }),
    buckets: await prisma.rateLimitBucket.count({ where: { key: { in: bucketKeys } } }),
    invitations: await prisma.userInvitation.count({ where: { email: pendingEmail } }),
  });

  assert.equal((await pruneExpiredData({ now: retentionNow, dryRun: true })).unconfirmedAccounts, 1);
  assert.equal(await unconfirmedLeft(), 4, "a dry run deletes no accounts");
  assert.deepEqual(await remaining(), { logs: 2, buckets: 2, invitations: 3 }, "a dry run deletes nothing");
  assert.equal((await pruneExpiredData({ now: retentionNow, auditRetentionDays: 365 })).unconfirmedAccounts, 1);
  assert.equal(await prisma.user.count({ where: { id: stale.id } }), 0, "an account unconfirmed for over 30 days is deleted");
  assert.equal(await unconfirmedLeft(), 3, "recent, waiting for a valid link, and admin accounts are kept");
  assert.equal(await prisma.auditEvent.count({ where: { action: `security.stale-${fixture}`, metadata: { path: ["email"], equals: staleEmail } } }), 0, "the log is cleaned like any deletion");
  assert.deepEqual(await remaining(), { logs: 2, buckets: 1, invitations: 2 }, "an incident keeps old logs");
  await pruneExpiredData({ now: retentionNow });
  assert.deepEqual(await remaining(), { logs: 1, buckets: 1, invitations: 2 });
  await assert.rejects(pruneExpiredData({ now: retentionNow, auditRetentionDays: 30 }), /AUDIT_RETENTION_DAYS/);
  await prisma.rateLimitBucket.deleteMany({ where: { key: { contains: fixture } } });
});

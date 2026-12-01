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
  const [leavingEmail, neighbourEmail, pendingEmail] = fixtureEmails.slice(5);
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
  const remaining = async () => ({
    logs: await prisma.auditEvent.count({ where: { id: { in: [oldLog.id, recentLog.id] } } }),
    buckets: await prisma.rateLimitBucket.count({ where: { key: { in: bucketKeys } } }),
    invitations: await prisma.userInvitation.count({ where: { email: pendingEmail } }),
  });

  await pruneExpiredData({ now: retentionNow, dryRun: true });
  assert.deepEqual(await remaining(), { logs: 2, buckets: 2, invitations: 3 }, "a dry run deletes nothing");
  await pruneExpiredData({ now: retentionNow, auditRetentionDays: 365 });
  assert.deepEqual(await remaining(), { logs: 2, buckets: 1, invitations: 2 }, "an incident keeps old logs");
  await pruneExpiredData({ now: retentionNow });
  assert.deepEqual(await remaining(), { logs: 1, buckets: 1, invitations: 2 });
  await assert.rejects(pruneExpiredData({ now: retentionNow, auditRetentionDays: 30 }), /AUDIT_RETENTION_DAYS/);
  await prisma.rateLimitBucket.deleteMany({ where: { key: { contains: fixture } } });
});

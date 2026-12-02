# Authentication and account recovery

Updated: 2026-12-02

## Account policy

- There is no registration and no account for visitors. Followed municipalities are kept in the visitor's own browser. Only staff have accounts, and an account without staff rights (role `user`) cannot sign in even with the right password.
- Sign-in attempts are throttled inside the Auth.js credentials provider (`lib/server/credentials-auth.ts`), per client and per client and email address, so calling the callback endpoint directly does not bypass the limit. There is no limit per account across different client addresses.
- Account state (deactivated) is only revealed together with the correct password.
- No one can sign in on a kiosk screen. See the kiosk section in the README.
- Staff must be invited by the superadmin; an invitation always gives administrator access. Accepting the single-use invitation confirms control of the invited mailbox.
- The initial superadmin is created through the one-time setup flow and is marked verified because the deployment owner selected and provisioned that address.
- Password reset is available only to active, confirmed staff accounts. The response is generic whether or not an address exists.
- A signed-in user can change the password on `/{locale}/account`. The current password is required, attempts are limited to five per account per 15 minutes, outstanding reset links stop working, and every session is signed out. No notification email is sent.
- The superadmin sees invitations that have not been accepted in `/{locale}/admin/users` and can revoke them, which makes the emailed link stop working.
- The superadmin can transfer the role to an active, confirmed administrator in `/{locale}/admin/users`, confirmed with their password. The former superadmin becomes an admin in the same transaction and both are signed out, so there is always exactly one superadmin. Transfer the role before deleting the superadmin account.
- The invitation page is available in all supported locales. The invitation email and the admin pages are in Danish and English only.
- A successful password reset increments `sessionVersion`, invalidating existing JWT sessions on their next authenticated request. Deactivation and role changes do the same.

## Token handling

`UserActionToken` stores only a SHA-256 hash of a random 256-bit token. Reset tokens expire after one hour. Requests invalidate prior outstanding tokens of the same purpose. Tokens are consumed once in a database transaction. 
The reset requests use distributed database rate limits and generic user-facing responses. Mail-provider failures are recorded as security events without recording the raw token or email address.

## Required configuration and deployment

Preview must have its own `RESEND_API_KEY` and `MAIL_FROM`; `MAIL_REPLY_TO` is optional. The sender domain must be verified in Resend. Use an approved test mailbox to verify registration, resend, invitation, and reset delivery. Do not use a production mailbox or production Resend key for Preview.

The additive Prisma schema change is applied to the Preview database `neondb` on Neon branch `staging` (2026-10-02). A Neon snapshot named `before-account-verification-schema` was created first. The one pre-existing staging superadmin was marked verified using its account creation time so the staging owner can continue signing in. Production remains untouched until rollout decisions and Preview acceptance are complete. This repository currently uses `prisma db push`, not checked-in SQL migrations. Confirm the generated schema diff and take a Neon snapshot before each environment schema change.

## Operational follow-up

- A daily GitHub Actions cleanup workflow and `npm run data:cleanup` remove action tokens after their 30-day retention window, together with other data past its retention period (see `docs/v1-data-retention-and-deletion.md`). The workflow is restricted to `main` and requires the production `DATABASE_URL` repository secret.
- Administrator MFA or organizational SSO is deferred by the project owner. Credentials authentication does not provide MFA; do not broaden administrator access until a solution and rollout are approved.
- Browser coverage exercises a seeded password-reset link, successful sign-in with the new password, rejection of token reuse, and that an account without staff rights cannot sign in. Database integration coverage exercises single-use behavior and session invalidation.
- Password recovery copy is provided for all supported locales (`da`, `en`, `uk`, `ar`, `fa`, `ur`, `pl`, `de`), including right-to-left layout for Arabic, Persian and Urdu.

## Verification

Run `npm run verify:ci`. The database integration suite must run in GitHub Actions against its disposable PostgreSQL database (`RUN_DB_INTEGRATION_TESTS=1`). E2E tests run separately with the isolated `branches_map_e2e` database and `RUN_E2E_TESTS=1`; never point these suites at Preview or Production.

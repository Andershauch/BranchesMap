# JOBVEJ V1 Data Retention and Deletion

Date: 2026-04-18. Updated: 2026-12-01.

## Purpose

This note defines the concrete V1 retention and deletion position for JOBVEJ.

It is written for controlled pilot operation and support. It is not a full municipal legal package, but it is the operational rule set the team must actually follow before V1 goes live.

## Scope

This note covers:

- user accounts
- follows
- saved searches
- audit and security events
- rate-limit buckets
- imported product data

## V1 retention rules

### 1. Auth session state

- Citizen sessions have a maximum lifetime of 7 days.
- Session refresh/update window is 12 hours.
- Session cookies are expected to be secure in production.

Operational intent:

- keep sign-in persistent enough for normal citizen use on mobile
- avoid long-lived session exposure

### 2. User accounts

Stored data:

- email
- optional name
- role
- password hash
- locale preference

Retention rule for V1:

- retain until the user deletes the account, asks for deletion, or support initiates an approved deletion
- accounts whose email address was never confirmed are deleted 30 days after creation by the daily cleanup job; an account with a confirmation link that is still valid is kept, and so are admin and deactivated accounts
- no automatic inactivity deletion of confirmed accounts is implemented in product code in V1
- admin accounts must be reviewed manually and must not be shared accounts

### 3. Follows and saved searches

Stored data:

- followed municipalities
- saved-search records
- associated timestamps and product state

Retention rule for V1:

- retain while the account exists
- delete immediately when the account is deleted
- users may also remove follows and saved searches individually through the product

Implementation note:

- current schema uses cascading delete from `User` to `SavedSearch` and `SearchFollow`

### 4. Audit and security events

Stored data:

- auth events
- security events
- selected admin-sensitive actions
- event metadata and timestamps

Retention rule for V1:

- retain for 180 days as the default operational period
- if an event is part of an active incident or abuse investigation, retention may be extended to up to 365 days
- the daily cleanup job deletes events older than 180 days
- during an investigation, set the GitHub repository variable `AUDIT_RETENTION_DAYS` to a number from 181 to 365 before the events reach 180 days, and remove it when the case is closed. The setting keeps all events, not only those in the case

Deletion behavior when a user account is deleted:

- audit rows linked through `userId` are detached from the user record by database relation behavior
- the deletion process keeps rows that identify the person, but removes the email address, user id and IP address from their metadata, and clears `entityId` for `User` and `UserInvitation` rows

### 5. Rate-limit buckets

Stored data:

- derived request-throttling counters
- reset timestamps

Retention rule for V1:

- operational only
- retain no longer than 7 days
- keys can contain an email address and an IP address
- the daily cleanup job deletes every counter whose time window has closed

### 6. Invitations and account tokens

- invitations that are never accepted are deleted by the daily cleanup job 30 days after they expire
- accepted invitations are kept until the account is deleted
- account tokens are deleted 30 days after they expire

### 7. Imported product data

Stored data:

- Jobindsats import runs
- municipality job snapshots
- translation/product metadata

Retention rule for V1:

- treated as product data, not citizen personal data
- retained according to product and operational need

## Deletion requests

### Standard service target

- user deletion requests should be completed within 30 calendar days
- if the request is straightforward, target same-week completion

### Approved V1 deletion process

1. Confirm which account is being deleted.
2. Confirm the request is legitimate through the agreed support process.
3. Run a dry-run deletion review:
   - `npm run user:delete -- --email user@example.com`
4. Review the output and confirm it matches the intended account.
5. Execute deletion:
   - `npm run user:delete -- --email user@example.com --execute`
6. Record that deletion was completed in the support log or release/support note.

### Self-service deletion

- citizens can delete their own account on `/{locale}/account`; it removes the same data as the deletion script (section "What the deletion script does")
- the only trace is a log row saying that a self-service deletion happened, without identifiers
- admin and superadmin accounts cannot delete themselves in the app

### Admin-account deletion

- transfer the superadmin role before deleting the account that holds it

- admin accounts must not be deleted casually
- review admin access first
- if deletion is still required, execution must be explicit:
  - `npm run user:delete -- --email admin@example.com --execute --allow-admin`

## What the deletion script does

The V1 deletion script:

- finds the user by normalized email
- shows the impact in dry-run mode by default
- blocks admin deletion unless `--allow-admin` is supplied
- redacts the log rows that identify the person (see section 4)
- deletes invitations sent to the address and request counters containing it
- deletes the user record
- relies on cascade deletion for follows, saved searches, account tokens and invitations the user has sent
- also works without an account, for someone who was only invited or only attempted to sign in

## Daily cleanup job

The GitHub Actions workflow `Clean up expired data` runs `npm run data:cleanup` against production from `main`. To see what would be deleted without deleting it:

- `npm run data:cleanup -- --dry-run`

## V1 limitations

The following are still true in V1:

- self-service deletion covers citizen accounts only
- the cleanup job only runs against the production database
- deletion does not reach copies outside the database: sent mail in Resend, platform logs in Vercel, and Neon history and snapshots until they expire
- log rows about other people that a deleted administrator created (for example an invited address) remain until the 180-day limit
- there is no rule yet for confirmed accounts that are no longer used
- there is no formal legal workflow embedded in the product itself

## Required operational follow-up

Before V1 goes live, operations must still define:

- the actual support contact channel used in citizen-facing text
- where deletion requests are logged
- who is authorized to execute deletion for normal users
- who is authorized to approve deletion of an admin account

## Related documents

- `docs/privacy-and-compliance-basics.md`
- `docs/compliance-and-security-assessment.md`
- `docs/v1-go-live-plan.md`

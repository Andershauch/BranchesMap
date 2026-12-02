# JOBVEJ Privacy and Compliance Basics

Date: 2026-04-18

## Purpose

This note captures the minimum privacy/compliance baseline for a V1 release.

It is not a full municipal DPIA or legal package. It is the minimum operational statement needed to understand what the product stores, why it stores it, and what still requires later governance work.

## Data categories currently processed

### Account data

- email
- optional display name
- role (`user` / `admin`)
- password hash
- Auth.js session state backed by a signed secret

Purpose:
- authentication
- access control
- account identification

### User preference and product-use data

- translation edits made through admin tooling

Followed municipalities are not stored on the server. They live only in the visitor's own browser; see `docs/v1-privacy-notice.md`.

Purpose:
- allow admins to maintain translation quality

### Operational and audit data

- auth events
- security events
- selected admin actions
- event metadata such as route, flow, reason and actor linkage

Purpose:
- abuse detection
- operational troubleshooting
- accountability for admin-sensitive actions

### External and imported content

- Jobindsats import snapshots
- derived ranking and title metadata

Purpose:
- show municipality-level job/industry information

## Access model

- anonymous users can access public map and municipality views
- followed municipalities are kept only in the visitor's own browser, so they need no sign-in
- only staff have accounts and can sign in
- admins can access admin tools and security/translation operations
- server-side gating is used for private and admin routes

## Minimum retention position for V1

The concrete V1 retention and deletion policy now lives in:

- `docs/v1-data-retention-and-deletion.md`

This project still does not implement a full automated retention/deletion lifecycle in product code.

For V1, the operational position is:

- staff accounts are retained until the person leaves and the superadmin removes the account
- the server stores no follows or saved searches
- audit/security events are retained for operational review with a 180-day default retention window
- imported Jobindsats data is retained as product data, not user data

Current operational deletion handling:

- visitors have nothing to delete on the server; they erase their own list in the browser
- operations can process a deletion request with `npm run user:delete -- --email user@example.com`, also for someone who was invited but has no account
- a daily job deletes data past its retention period; see `docs/v1-data-retention-and-deletion.md`
- the deletion script defaults to dry-run and requires explicit execution

## Authentication and admin position for V1

- staff sessions use a 7-day maximum lifetime
- session refresh/update window is 12 hours
- secure cookies are required in production
- `APP_BASE_URL` is required in production so redirects and same-origin checks use one canonical origin
- `AUTH_SECRET` is a production requirement and must be managed as a deployment secret
- admin access is a role stored in the database; only the superadmin can invite, promote or demote admins
- admin access must only be granted to named individual accounts, never shared accounts

## Reception and kiosk privacy position

- reception browsing is public and should not require login
- kiosk-specific behavior is only enabled on the explicit kiosk route with `?kiosk=1`
- QR handoff must send the citizen to the normal mobile route without kiosk mode
- idle reset is part of the privacy posture because it reduces the chance that one visitor leaves confusing UI state for the next visitor

## V1 limitations

The following still remain outside the current V1 baseline:

- formal legal-basis mapping per data category
- an automatic rule for staff accounts that are no longer used
- formal privacy notice inside the product UI flow
- supplier/data-processor review pack
- incident response governance beyond engineering notes

## Practical release position

For V1, the app should be treated as:

- suitable for controlled release and product validation
- not yet equivalent to a full municipal citizen-service compliance package

## Related documents

- `docs/compliance-and-security-assessment.md`
- `docs/security-authorization-audit.md`
- `docs/v1-hardening-verification.md`
- `docs/v1-data-retention-and-deletion.md`
- `docs/v1-privacy-notice.md`
- `docs/v1-security-monitoring-thresholds.md`

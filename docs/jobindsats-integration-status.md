# Jobindsats integration status

Checked: 2026-12-02. This note describes the v3 integration, how it was verified, and how its health is monitored.

## Current API

The integration uses Jobindsats API v3 at `https://api.jobindsats.dk/v3`.

- Authentication is `Authorization: Bearer <JOBINDSATS_API_TOKEN>`.
- Every request specifies `format=json`.
- Discovery uses `/subjects`, `/tables`, and `/table/<table_id>`.
- Data uses `/data/<table_id>` with period, hierarchy and measure-group parameters.
- The daily import uses measurement `y25i07` and imports open positions, daily average positions, and newly posted positions by municipality and ESCO title.
- Jobindsats values are snapshots, not individual job advertisements with addresses. The app's sample job cards remain demonstration content until a separate job feed is connected.

STAR closed API v2 on 2026-09-30. The v3 interface changes endpoint paths, parameter names and response shape, and requires Bearer authentication. New development must target v3. STAR says existing API keys can be reused with v3, so this migration does not by itself require a new token.

## Verification performed

- 2026-09-30: `GET /v3/table/y25i07?format=json` returned HTTP 200 with period, dimension, and measure metadata.
- 2026-09-30: the updated Node client returned HTTP 200 for v3 subjects, filtered table groups, Y25i07 metadata, and the full relevant-table discovery pass.
- 2026-09-30: the same metadata endpoint returned HTTP 401 when called with the v2 raw-token header, confirming that the old client header is not compatible with v3.
- 2026-09-30: a v3 data request for Næstved and the latest month returned HTTP 200 and the expected six columns: period, area, ESCO title, open positions, daily average, and newly posted positions.
- 2026-10-01: live v3 requests for `Y25i07`, period `2026M08`, matched the staging snapshots for all three measures in five municipalities:

  | Municipality | Open positions | Daily average | Newly posted |
  | --- | ---: | ---: | ---: |
  | Kalundborg | 352 | 183 | 185 |
  | Køge | 718 | 388 | 341 |
  | Næstved | 703 | 349 | 355 |
  | Slagelse | 770 | 423 | 330 |
  | Sorø | 246 | 127 | 148 |

- 2026-09-30: the staging import completed twice for all 43 active municipalities for `2026M08`. The rerun remained idempotent: 43 snapshots, 293 category rows, and 2,009 top-title rows.
- At the time of the 2026-09-30 check, v2 still returned HTTP 200 for the Y25i07 table catalogue with its legacy raw-token header. STAR closed v2 on that date; the earlier response did not establish continuing availability.
- `scripts/jobindsats-discovery.ps1` and the scheduled import must use v3 and Bearer auth together; do not change one without the other.
- 2026-10-01: scheduled GitHub run `36850611108` (run 175) failed because its `main` checkout called the closed v2 endpoint with the old raw-token header. The 2026-10-02 run `36994513673` also failed on `main`. This is consistent with the retired API contract and is not evidence that the key needs rotation.

## Production status (2026-12-02)

The v3 integration has been live on `main` and in production since the staging release was merged.

- The scheduled import succeeded on every day checked from 2026-11-27 to 2026-12-01. GitHub starts the job late: it was scheduled for 04:00 UTC but started between 12:00 and 22:00 UTC, and a gap of 31 hours between two runs has been seen.
- The database holds snapshots for all 43 active municipalities for each month from 2026M07 to 2026M10. 2026M10 is the latest period Jobindsats publishes, so the daily runs re-import the same period until the next month is released.
- The branch `fix/jobindsats-v3-import` is fully contained in `main` and can be deleted.
- Individual job cards (387 rows) are still sample data. Jobindsats provides counts, not advertisements.

## Showing period and monitoring

- Each municipality page states which month the figures are for (for example "oktober 2026"), taken from the latest imported snapshot. The text is `municipalityPage.dataPeriod` and exists in all eight locales. It is not part of the follow-change snapshot, so it does not mark follows as changed on its own.
- The admin overview shows the time of the last successful import and the period, with a warning when no import has completed for more than 72 hours or has never completed. The threshold allows for GitHub's start delays. The check uses the last *completed* run, so it also catches runs that never start, for example if the API key stops working.
- **Failure mail.** Recipients are set in the Vercel variable `ALERT_RECIPIENTS` (comma separated, at most five), so no address is stored in this public repository. Mail is sent from the `MAIL_FROM` sender through Resend, which processes the recipient address.
  - The import workflow calls `POST /api/ops/import-health` with the follow-check secret when a run fails, so the mail arrives within minutes.
  - Vercel Cron calls `GET /api/ops/import-health` every day at 07:00 UTC with `CRON_SECRET`. It mails only when the import is stale, has never completed, or its last attempt failed. This also catches a workflow that GitHub no longer starts; GitHub disables scheduled workflows in a repository with no activity for 60 days.
  - The "Send test alert" workflow sends one test mail on demand.
  - GitHub's own failure email to the person who last changed the workflow still exists as a third signal.

## Import operations

The daily GitHub Actions workflow runs `npm run jobindsats:daily` on Windows, then persists the mapped municipality snapshots. For a controlled check, query metadata or request one municipality into a temporary output folder before running a full import. The import is idempotent by municipality, source, table, and period.

The StatBank estimate path is no longer used by the public data (since 2026-12-02, PR #14); `ENABLE_LIVE_JOB_ESTIMATES` is `false` and the `/api/jobs` route and `lib/server/statbank-jobs.ts` remain only as unused code. The Jobindsats snapshot is the only source of figures; the app must show source and period clearly and must not present aggregate counts as specific live vacancies.

## Industry counts (2026-12-02)

Industry counts come from the 23 occupational areas (level 1 of the ESCOSTAR hierarchy), not from summing all levels. A check of the stored data found that the old sum was 2.1–2.8 times the total in all 43 municipalities. After the change the industries cover 83–99 % of the total (average 94 %). The import logs, per municipality, how much of the total the areas cover and how much is shown as an industry. Details: `docs/jobindsats-v1-product-logic.md`.

## Follow-up

1. Refresh this note when STAR changes table metadata, especially the ESCO hierarchy or yearly title values.

## Official references

- [Jobindsats API v3 guide](https://jobindsats.dk/api/kom-i-gang/brugervejledning-til-version-3/)
- [Announcement of v3 and v2 retirement](https://jobindsats.dk/nyheder/nyhed/ny-version-af-jobindsats-api-er-nu-klar-til-brug/)
- [Jobindsats API v2 guide](https://www.jobindsats.dk/api/kom-i-gang/brugervejledning-til-version-2/)

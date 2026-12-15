# Jobindsats import server

The daily Jobindsats import runs in a Docker container on a machine we control. The website still runs on Vercel.

## Why not GitHub Actions or Vercel

`api.jobindsats.dk` silently drops connections from cloud networks. In December 2026 the GitHub Actions job failed on most days with "Unable to connect to the remote server", and a test from Vercel (Frankfurt) timed out on 15 of 15 attempts. A home network gets through.

Before moving the container to another host, such as Coolify on Hetzner, check from that host that the API answers:

```sh
curl -s -o /dev/null -w "%{http_code}\n" --max-time 20 "https://api.jobindsats.dk/v3/table/y25i07?format=json"
```

`401` means the connection works (the call has no token). A timeout means the host is blocked.

## How it works

`scripts/jobindsats-scheduler.ts` checks every hour, and once on start, when the last import completed (`ImportRun` with status `completed`).

- If that is more than 23 hours ago (`JOBINDSATS_IMPORT_EVERY_HOURS`), it runs `npm run jobindsats:daily`: the Y25i07 import and the translation sync.
- If the machine was off, the missed import runs as soon as the container is back.
- Each request to Jobindsats is retried up to five times over about 5.5 minutes before the run fails.
- After a failed run it waits at least 3 hours before trying again.

Every run, failed ones included, is recorded in `ImportRun`. The Vercel cron `/api/ops/import-health` reads that table each morning and mails `ALERT_RECIPIENTS` when the last attempt failed or no import has completed for 3 days. So alerts do not depend on the container.

## Set up

1. Install Docker Desktop and turn on "Start Docker Desktop when you sign in".
2. Copy `.env.import.example` to `.env.import.local` and fill in the production `DATABASE_URL` and `JOBINDSATS_API_TOKEN`. The file is git-ignored.
3. From the repository root:

```sh
docker compose up -d --build
```

The container restarts by itself (`restart: unless-stopped`), including after a reboot once Docker Desktop is running.

## Everyday commands

```sh
docker compose logs -f jobindsats-import                           # follow the log
docker compose exec jobindsats-import npm run jobindsats:daily     # import now
docker compose up -d --build                                       # deploy a new version after git pull
docker compose down                                                # stop
```

## Fallback

`.github/workflows/jobindsats-daily.yml` can still be started by hand in GitHub Actions. It has no schedule, and it only works on days when GitHub's runners get through.

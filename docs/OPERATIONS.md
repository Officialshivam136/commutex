# Running CommuteX in production

What to set up around the app so problems are seen early and fixes are safe. Start with the first four sections before real
people use it.

## 1. Staging

Run a second copy that is exactly like production but with its **own** database, its own secrets, and a test Firebase
project, so nothing you try can touch real people.

- Deploy the same Docker image with different environment variables ([DEPLOYMENT.md](DEPLOYMENT.md)): a separate
  `MONGODB_URI` (a free Atlas cluster is fine), a different `TOKEN_SECRET`, and `APP_URL=https://staging.yourcompany.com`.
- Point a test build of the app at it: build with `API_BASE_URL=https://staging.yourcompany.com`.
- Create a test company and a few test accounts there with `node dist/cli.js add-company ...` and `grant`.
- **Never** copy production data into staging: it contains people's emails and phone numbers.
- Release flow: merge > deploy to staging > run the smoke test (section 3) and click through the key journeys > deploy the
  same image to production > smoke test again.

## 2. Monitoring and alerts

| Watch | How | Alert when |
|---|---|---|
| Is it up | An uptime monitor (UptimeRobot, Better Stack, your host's checks) on `GET /api/health`. It answers 503 while the database is down. | Down for 2 minutes |
| Errors | Every request is one JSON log line with a `requestId`; server errors have `"level":"error"`. Ship stdout to a log service (your host's logs, Better Stack, Grafana Loki, CloudWatch). | More than a handful of `level:error` lines in 5 minutes |
| Slow requests | The same lines have `ms`. | p95 over 1 second |
| Email | Your SMTP provider's dashboard: bounces and complaints. Sign-up codes are email. | Bounce rate above 2% |
| Database | Atlas alerts: connections, CPU, disk, replication lag. | Atlas defaults, plus disk over 70% |
| Housekeeping job | It logs `"job":"housekeeping"` hourly when it creates rides or deletes accounts, and `level:error` if it fails. | An error line |
| Push | The server logs `[push] failed` and `[push] FCM error` lines. | Repeated errors |
| Certificate | Your host or Cloudflare renews it; also let the uptime monitor check the HTTPS certificate. | 14 days to expiry |

If a user reports "it failed", ask for the **request id** from the error screen or a screenshot: it finds the exact log line.

Optional, when you want crash and error grouping: add Sentry (or similar) to the server, the website and the app. It needs an
account and a DSN, so it is not wired in; nothing in the code blocks adding it.

## 3. After every deploy: the smoke test

```bash
node tools/smoke-test.mjs https://commute.yourcompany.com
```

It checks, without changing any data: the API and database are up; answers are not cached; security headers are set; the
website and its pages load; unknown API paths answer JSON; cross-site requests are refused; a wrong password does not reveal
whether an account exists; private data needs sign-in; and the development inbox is **not** exposed. It exits 1 on any
failure. In GitHub: Actions > **Smoke test a deployed site** > Run workflow. CI also runs it against a development server on
every push (`--dev` skips the website and development-inbox checks).

Then click through by hand on staging or production: sign in as a test account, find a ride, open a ride page (map and car
image appear), open Company admin as an admin, and on a phone sign in and open Notifications.

## 4. Backups and a restore drill

A backup you have never restored is a hope, not a backup.

- Atlas: turn on **Cloud Backup** (continuous or daily snapshots) and set retention (at least 7 days).
- Own server: a nightly `mongodump --archive --gzip`, copied off the machine, kept for 14 days.
- **Drill (do it before launch, then every quarter):** restore the latest backup into a scratch cluster or database, point a
  staging server at it, sign in, and confirm rides and people are there. Time it. Write the steps and the time down.
- Account deletion is permanent after 7 days. Backups hold deleted people until they expire; say so in the privacy notice
  (retention period) when your lawyer reviews it.

## 5. Scaling and limits

- Start with **one** server instance. Rate limits are kept in memory per instance, so with several instances each has its own
  counters. Before scaling out, put rate limiting at the load balancer or move it to a shared store (Redis).
- The hourly housekeeping job runs on every instance and is safe to repeat (it only fills gaps and deletes accounts that are
  due), so no leader election is needed.
- Atlas M10 is enough for thousands of employees: the data is small. Watch connections and CPU.
- Map images come from OpenStreetMap's free tile server, which is fine for a pilot. For real traffic use a paid tile provider
  (`MAP_TILE_ORIGINS` on the server, `VITE_MAP_TILES_URL` when building the website).

## 6. Security routines

- Rotate `SMTP_URL` and the database password every 6 to 12 months; rotating `TOKEN_SECRET` signs everyone out.
- Keep dependencies current: CI runs `npm audit` on every push; update when it fails, and run `flutter pub outdated` for the app.
- Admins are the most valuable accounts. Give admin to as few people as possible, and review the **Audit log** monthly.
- Before launch, have the sign-in, tenant-isolation and admin features reviewed or penetration-tested by someone outside the team.
- If a secret leaks: rotate it at once (database password, SMTP password, `TOKEN_SECRET`, Firebase key, the upload keystore if
  it was exposed: contact Google Play support for an upload-key reset).

## 7. Incident basics

1. Check `/api/health` and your uptime monitor; look at recent `level:error` log lines.
2. Roll back to the previous image if the problem started with a deploy (keep the last 3 images).
3. Tell the affected companies' admins in plain words what happened and when it is fixed.
4. After it is over, write down the cause and one change that prevents it.

## 8. Support and safety operations

- Name who reviews safety **reports** at each company and how fast (admins are notified in the app, by email only if you
  configure that). The app tells people that CommuteX cannot send help and to call 112.
- Publish a support email address on the website, the Play listing and the delete-account page.
- Decide how long closed reports are kept and tell people (privacy notice).

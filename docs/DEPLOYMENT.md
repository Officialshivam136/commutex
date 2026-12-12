# Deploying CommuteX

CommuteX ships as **one Docker image**: the API serves the built website from the same origin, so the session cookie
works without any CORS setup. You run that image somewhere with HTTPS in front of it, and point it at a MongoDB database
and an SMTP email provider.

## What you need (only you can provide these)

| Thing | Why | Examples |
|---|---|---|
| A **MongoDB** database | All data | MongoDB Atlas (managed; an M10 or larger for production, in the Mumbai region `ap-south-1` for Indian users), or the `mongo` container in `deploy/docker-compose.yml` on your own server |
| An **SMTP email provider** with a verified sending domain | Sign-up and reset codes, ride notices | Amazon SES (Mumbai region), SendGrid, Mailgun, Postmark, Zoho Mail, Google Workspace |
| A **domain** with HTTPS | The website address; the session cookie is HTTPS-only in production | `commute.yourcompany.com` behind Caddy, nginx, Cloudflare, or your host's load balancer |
| A **host** that runs a container | Runs the app | Render, Railway, Fly.io, AWS (App Runner, ECS, Lightsail), Azure Container Apps, Google Cloud Run (set min instances to 1, because of the hourly job), or any Linux VPS with Docker |
| **Legal review** | The privacy notice (`/privacy`) and terms (`/terms`) are drafts | A lawyer familiar with India's DPDP Act 2023 and motor-vehicle / insurance rules for private ride sharing |

Not needed: no Google Maps key (the site links to Google Maps for shared locations and never embeds a map), no payment
provider (CommuteX handles no money), no SMS provider.

## Environment variables

Set these in your host's secret settings. Never commit them. Full descriptions: `server/.env.example`.

| Variable | Required | Value |
|---|---|---|
| `NODE_ENV` | yes | `production` (already set in the image) |
| `MONGODB_URI` | yes | `mongodb+srv://USER:PASSWORD@cluster.xxxxx.mongodb.net/commutex` |
| `TOKEN_SECRET` | yes | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Changing it signs everyone out. |
| `MAIL_DRIVER` | yes | `smtp` |
| `SMTP_URL` | yes | `smtps://USER:PASSWORD@smtp.example.com:465` (URL-encode special characters in the password) |
| `MAIL_FROM` | recommended | `CommuteX <no-reply@commute.yourcompany.com>` on a domain your provider verified (SPF and DKIM) |
| `APP_URL` | yes | `https://commute.yourcompany.com` |
| `TRUST_PROXY` | behind a proxy | `true`, so rate limits see real client addresses |
| `PORT` | no | `4000` by default |
| `DELETION_GRACE_DAYS` | no | `7` by default |
| `FCM_SERVICE_ACCOUNT_JSON` | for phone push | Firebase service-account key as one line of JSON; without it the mobile app has no push (see [PLAY_STORE.md](PLAY_STORE.md)) |
| `MAP_TILE_ORIGINS` | no | Origins the website loads map images from; default OpenStreetMap |

The server **refuses to start** in production if the database, secret, SMTP or `APP_URL` is missing, so a
misconfiguration shows up at deploy time, not when the first person signs up.

## Option A: a managed container host (with MongoDB Atlas)

1. Create the Atlas cluster, a database user, and allow your host's outbound IPs (or use Atlas private networking).
2. Point your host at this repository's `Dockerfile` (or build and push the image yourself:
   `docker build -t commutex . && docker push ...`).
3. Set the environment variables above, the port to `4000` and the health check path to `/api/health`
   (it answers 503 while the database is unreachable).
4. Attach your domain; the host provides HTTPS.
5. Run **one** instance to start with. (Rate limits are kept in memory per instance; if you scale out, put the limits on
   your load balancer as well.)

## Option B: one Linux server with Docker Compose

```bash
git clone <your repository> commutex && cd commutex
cp deploy/.env.example deploy/.env        # fill in TOKEN_SECRET, APP_URL, SMTP_URL, MAIL_FROM
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
```

This runs the app and MongoDB 7 (data in the `mongo-data` volume). The app listens on `127.0.0.1:4000` only; put an
HTTPS reverse proxy in front, for example Caddy:

```
commute.yourcompany.com {
    reverse_proxy 127.0.0.1:4000
}
```

Back up the database (for example a nightly `docker compose exec mongo mongodump --archive --gzip > backup.gz`, copied
off the server), and test restoring it.

## First start: create the first company and admin

On an empty database nobody can sign up, because sign-up needs a company that owns the email domain. Run these where the
app runs, with the same environment (in Docker: `docker compose -f deploy/docker-compose.yml exec app node dist/cli.js ...`;
on a host with a shell into the container: `node dist/cli.js ...`):

```bash
node dist/cli.js add-company "Your Company" yourcompany.com ADMIN_APPROVAL
```

Then sign up on the website with your own `@yourcompany.com` address and verify the emailed code (which also proves SMTP
works). Then:

```bash
node dist/cli.js grant you@yourcompany.com PLATFORM_ADMIN
```

Sign in again: **Company admin** appears in the menu. From there:

- **Places and policy:** add your office(s) and pickup areas (broad neighbourhoods, with latitude and longitude; right-click
  a spot in Google Maps to copy them), choose the joining policy, and whether two-wheelers are allowed.
- **People:** approve the people waiting, and make other admins.
- **All companies** (platform admins only): add more companies and their domains, and appoint each one's first admin.

Every admin action is in the **Audit log**, including the command-line ones.

## Running it

- **Logs:** one JSON line per request on stdout (time, request id, method, path, status, duration, user id; never bodies,
  passwords or codes). Error responses carry the same `requestId`, so a screenshot from a user leads to the log line.
- **Health:** `GET /api/health` for uptime monitoring (UptimeRobot, Better Stack, your host's checks).
- **Background job:** each instance runs an hourly job that opens weekly rides two weeks ahead and deletes accounts whose
  grace period has ended. It is safe to run on several instances.
- **Updates:** CI (`.github/workflows/ci.yml`) runs the tests and builds the image on every push. Deploy the image from
  `main`; indexes are updated on start.
- **Secrets:** rotate `SMTP_URL` and the database password at your provider; rotating `TOKEN_SECRET` signs everyone out.

## Before real people ride

- [ ] Privacy notice and terms reviewed by a lawyer and replaced (`frontend/src/pages/public/InfoPages.tsx`).
- [ ] Insurance position for private-vehicle commute sharing (and two-wheelers, if allowed) checked with your insurer.
- [ ] A named person at each company who reviews safety reports, and how quickly.
- [ ] SPF, DKIM and DMARC set for the sending domain; a test sign-up email arrives in the inbox, not spam.
- [ ] Database backups scheduled and one restore tested.
- [ ] Uptime monitoring on `/api/health`.

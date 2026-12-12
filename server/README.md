# CommuteX API

The backend for the CommuteX website: Node.js, Express 5, MongoDB (with Mongoose), Zod for request validation and
Nodemailer for email.

## Run it

```bash
cd server
npm install          # uses legacy-peer-deps (set in .npmrc) to work around an npm 10.8 bug
npm run dev          # http://localhost:4000/api
```

No database to install: in development, with `MONGODB_URI` empty, the server starts an embedded MongoDB that keeps its
data in `server/.data/mongo`. The first run downloads the MongoDB server binary (about 600 MB) from mongodb.org; later
runs reuse it. On every start it also adds the sample company **Acme Technologies** (`@acme.test`), sample coworkers,
a company admin (`admin@acme.test`) and a platform admin (`platform@acme.test`), all with the password
`Demo-Commute-2026` (see `src/seed.ts`), and rides for the coming weekdays. Set `SEED=off` to skip that.

Run the website alongside it (`npm run dev` in `frontend/`): Vite forwards `/api` to this server, so the browser sees
one origin and the session cookie just works.

In development email goes to the console mailer: codes and notices are printed in this server's log and shown in the
website's "Development inbox" (from `GET /api/dev/outbox`, which exists only outside production). Set `MAIL_DRIVER=smtp`
and `SMTP_URL` to send real email.

## Test and build

```bash
npm test             # API tests against a throwaway in-memory MongoDB
npm run typecheck
npm run build        # compiles to dist/
npm start            # runs dist/ (production needs the variables below)
```

## Configuration

Every variable is described in [.env.example](.env.example). In production the server refuses to start without
`MONGODB_URI`, a real `TOKEN_SECRET`, real email (`MAIL_DRIVER=smtp` with `SMTP_URL`), `APP_URL`, or with rate limiting
off. See [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md) for going live.

### Admins

People sign up as employees. To make the first admin of a company, or the first platform admin (who can add companies):

```bash
npm run admin -- grant person@company.com COMPANY_ADMIN      # development (tsx)
npm run admin:prod -- grant person@company.com PLATFORM_ADMIN # production (after npm run build)
```

After that, admins manage everything from the website at `/admin`.

## API

All routes are under `/api`. Responses are JSON and never cached (`Cache-Control: no-store`); errors are
`{ "error": { "code", "message", "fields"? }, "requestId" }`, and clients branch on `code`. Changing requests must send
`X-Requested-With: commutex` (protection against cross-site requests). Every response carries an `X-Request-Id`, and
each request is logged as one JSON line.

| Area | Routes |
|---|---|
| Account | `POST /auth/register`, `/auth/verify-email`, `/auth/resend-code`, `/auth/login`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`; `GET /auth/me` |
| Profile | `PATCH /me`; `PUT` and `DELETE /me/photo`; `GET /users/:id/photo`; `POST /me/delete` (7-day grace), `POST /me/keep` |
| Company | `GET /company` (policy, offices, pickup areas) |
| Vehicles | `GET`, `POST /vehicles`; `PATCH`, `DELETE /vehicles/:id` |
| Commute | `GET /commute`; `PUT`, `PATCH`, `DELETE /commute/:direction` (`morning` or `evening`) |
| Rides | `GET /rides` (search), `GET /rides/recommended` (matching), `GET /rides/mine`, `GET /rides/:id`, `POST /rides`, `PATCH /rides/:id`, `POST /rides/:id/cancel` |
| Seats | `POST /rides/:id/requests`, `POST /bookings/:id/cancel`, `POST /bookings/:id/respond`, `GET /trips` |
| Weekly rides | `GET`, `POST /schedules`; `PATCH /schedules/:id` (pause), `POST /schedules/:id/skip`, `DELETE /schedules/:id` |
| Notifications | `GET /notifications`, `POST /notifications/read`; `PUT`, `DELETE /devices` (phone push tokens) |
| Safety | `GET`, `POST /blocks`, `DELETE /blocks/:userId`; `POST /reports`, `GET /reports/mine`; `POST /rides/:id/ratings`; `PUT`, `DELETE /rides/:id/location`, `GET /rides/:id/locations` |
| Company admin | `GET /admin/overview`; `GET /admin/people`, `POST /admin/people/:id/approve`, `/suspend`, `/reinstate`, `/role`; `GET /admin/vehicles`, `GET /admin/vehicles/:id/registration` (audited), `POST /admin/vehicles/:id/verify`, `/reject`; `GET`, `PATCH /admin/company`; `POST`, `PATCH /admin/offices` and `/admin/zones`; `GET`, `PATCH /admin/reports`; `GET /admin/audit` |
| Platform admin | `GET`, `POST /platform/companies`; `PATCH /platform/companies/:id`; `POST /platform/companies/:id/admins` |
| Other | `GET /health` (503 while the database is down) |

## How it keeps people safe and data correct

- **Sign-in:** passwords hashed with scrypt. Sessions are random tokens in an httpOnly, SameSite=Lax cookie; only a keyed
  hash is stored, and they expire. Five wrong passwords lock an account for 15 minutes. Sign-up and password reset never
  reveal whether an address is registered. A password reset signs out every browser.
- **Codes:** six digits, stored only as keyed hashes, 15-minute expiry, single use, at most five attempts (counted before
  comparing), one resend per minute.
- **Joining:** each company chooses whether a verified work email is enough, or an admin approves each person (the
  default, because a mailbox at the domain is not proof of employment).
- **Companies are separate:** every query is scoped to the caller's company. Anything you may not see answers 404, so ids
  reveal nothing.
- **Privacy:** coworkers get names, roles, areas and times. Never addresses, phone numbers, emails, emergency contacts or
  full registration numbers (last four characters only). Photos must be clean JPEGs (no camera data), and are served only
  to coworkers, and only while the owner shows them.
- **Admins** see work details only: never home areas, phone numbers, trips or locations. Area totals appear only when at
  least 5 people are in them. Every admin action, and every time a full number plate is shown, goes to the audit log.
- **Live location** is shared only when the person turns it on, only with the people on that ride, only from 30 minutes
  before departure to 3 hours after, and expires automatically.
- **Safety:** reports go to company admins (who are notified), blocking works both ways and ends seats between the two
  people, ratings are allowed once per person per ride within 7 days, and a driver's average shows only from 3 ratings.
  The website says plainly that CommuteX cannot send help, and points to 112.
- **Suspension and deletion** end the person's rides and seats at once and tell the riders. Deleted accounts are purged
  after the grace period by an hourly job.
- **Seats:** taken and released with single conditional updates. Two clicks racing for the last seat cannot both win
  (tested). Indexes enforce one open ride per driver, direction and day, one live request per person per ride, and one
  live seat per person per direction and day.
- **No money** passes through CommuteX: rides show a suggested share of running costs only.
- **Rate limits** on all routes, much stricter on sign-in and sign-up routes. Security headers via Helmet.

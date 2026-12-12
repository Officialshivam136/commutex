# CommuteX website

The CommuteX website: a public site (home, how it works, safety, for companies, privacy) and the signed-in app
(sign-up with a work email, profile, vehicles, commute, finding, recommended and weekly rides, seat requests,
notifications, emergency page, reports, blocking, ratings and opt-in live location during a ride), and the company admin
portal at `/admin` (people, vehicles, places and policy, reports, audit log; all companies for platform admins).

Built with React 19, TypeScript, Vite and React Router 7. No UI or state libraries; styling is plain CSS with design
tokens in `src/styles/tokens.css` (light and dark themes).

## Run it

The website talks to the CommuteX API in `../server`. Start that first (see [../server/README.md](../server/README.md)):

```bash
cd server && npm install && npm run dev       # API on http://localhost:4000
```

```bash
cd frontend && npm install && npm run dev     # http://localhost:5173
```

In development Vite forwards `/api` to the server, so the site and the API share one origin and the httpOnly session
cookie works without any CORS setup. In production, either serve `dist/` from the API server (`WEB_DIST`), or put both
behind one domain.

Sign up with any `@acme.test` address. In development the server prints email instead of sending it; the code appears in a
"Development inbox" box on the verification page. Or use **Try a sample account** on the sign-in page (Priya drives and
rides and has a seat request waiting; Meera only rides).

```bash
npm test           # unit tests, the HTTP client, and screen-level journeys (Vitest + Testing Library)
npm run build      # type-check and production build into dist/
```

`npm install` uses `legacy-peer-deps` (set in `.npmrc`) to work around an npm 10.8 bug with Vitest 4.

## Running without the server (demo mode)

`VITE_API_MODE=demo npm run dev` runs the whole site in the browser on sample data (`src/api/demo/`), for example for a
static preview. It enforces the same rules as the server and keeps everything in local storage. Admin tools, weekly
rides, notifications and safety actions need the server; the demo says so when you try them. Its simulated coworkers
confirm seat requests after a few seconds, and one of them asks for a seat on rides you offer. **Reset demo** in the
yellow bar wipes it. The journey tests run on it too.

## How the screens reach data

Screens only use the `CommuteXApi` interface in `src/api/api.ts`. `src/api/httpApi.ts` implements it against the server
(cookie session, `X-Requested-With` header on every request); `src/api/demo/demoApi.ts` implements it in the browser.
`src/main.tsx` picks one. Admin screens use `src/api/adminApi.ts` (server only).

## Layout

```
src/
  api/          types, the CommuteXApi interface, React context, the HTTP client, demo/ (in-browser backend)
  auth/         session context (who is signed in)
  components/   design-system components, layouts and guards, ride and profile pieces
  lib/          business rules (a copy of the server's, for instant feedback), India-time formatting, data loading
  pages/        public/, auth/, app/, admin/
  styles/       tokens, base, components, layout
```

## Principles carried over from the product brief

- People pick a **pickup area** (a neighbourhood), never an address. The browser is asked for location only when someone
  turns on live location for one ride, and only while that ride page is open.
- Registration numbers are shown to others as the last four characters only.
- "Verified" is only shown for what was actually checked; safety pages say plainly there is no emergency team and to
  call 112.
- No payments: rides show a suggested share of fuel costs, settled directly between coworkers.
- All times are shown in India time, whatever the browser's time zone.

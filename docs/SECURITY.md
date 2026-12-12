# Security review and penetration test

Done in November 2026 by attacking the running system as an outsider, as a malicious employee, and as a malicious company
admin, plus a code and configuration review. The attack harness is in the repository (`tools/pentest.mjs`) and runs in CI on
every push, so the fixes below cannot quietly regress.

**Result:** 159 automated attack checks, all holding after the fixes (154 functional + 5 rate-limit), 10 of 10 production-mode
smoke checks, 71 server tests, 0 known vulnerabilities in server and website dependencies. This is a strong self-test, not a
substitute for an independent penetration test before launch (see "What was not tested").

## Re-running it

```bash
# A scratch database on a development server (rate limits off), and a second copy with rate limits on:
cd server
MONGODB_URI=mongodb://127.0.0.1:27027/pentest SEED=off PORT=4100 RATE_LIMIT=off npx tsx src/index.ts
MONGODB_URI=mongodb://127.0.0.1:27027/pentest SEED=off PORT=4101 npx tsx src/index.ts
# Then, from the repository root:
BASE_URL=http://localhost:4100 MONGODB_URI=mongodb://127.0.0.1:27027/pentest node tools/pentest.mjs
BASE_URL=http://localhost:4101 MONGODB_URI=mongodb://127.0.0.1:27027/pentest node tools/pentest.mjs --rate-limit
node tools/smoke-test.mjs https://your-production-address        # safe to run against production: changes nothing
```

Only point the attack harness at a server you own and a scratch database. Never at production.

## What was found, and fixed

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | **High** | **The sign-in rate limit could lock a whole office out.** The strict limit (40 per 15 minutes per address) also covered `GET /auth/me`, which every page load calls, and the website treats a failure there as "signed out". Everyone at a company shares one office address, so normal use, or one person guessing passwords, could log everybody out. The general limit (300 per minute per address) would also have throttled a whole office. | Limits redesigned (`server/src/lib/limits.ts`): signed-in traffic is limited per **person**; password guessing counts only **failed** attempts, per account and address (10) with a higher per-address ceiling for password spraying (300); email-sending endpoints count every call (20); the session check has no strict limit. Verified by tests and live. |
| 2 | **Medium** | **A blocked person could still open the blocker's ride by its address** if they had asked for a seat earlier (the "involved in this ride" check counted cancelled requests). | Rides now answer "not found" to someone the driver has blocked. People keep the history of rides they blocked others from. |
| 3 | **Medium** | **The password-hash upgrade path was broken.** The code promised hash parameters could be raised later, but verification ignored the stored parameters, so raising the cost would have locked every user out. The cost was also below current OWASP guidance. | Verification now uses each hash's own parameters; cost raised to scrypt N=2^15, r=8, p=3; hashes are upgraded automatically at the next successful sign-in; absurd parameters in a corrupted record are refused. |
| 4 | Low | **Common passwords were accepted** (`password1234`, `Welcome@2026`, `P@ssw0rd2026`): only length and a few patterns were checked. | A denylist of the worst passwords and their usual dressings (digits, symbols, look-alike letters, keyboard runs). Applies to sign-up and password reset. |
| 5 | Low | Sign-up silently ignored unknown fields (everything else rejects them). | Sign-up is now strict. |
| 6 | Low | Release builds of the mobile app relied only on the OS and CI to refuse a plain-http server address. | The app now refuses to start a release build with a non-https `API_BASE_URL`. |
| 7 | Hygiene | `.pg/` (a bundled PostgreSQL) and local scratch folders were not in `.gitignore`. | Added. |

Also found while building the Android release (not a vulnerability): an outdated transitive plugin and a Windows
cross-drive Kotlin setting stopped the Android build; both fixed, and the debug build now succeeds.

## What held up

- **Authentication:** wrong password and unknown account give identical answers and timing; sign-up and password reset never
  reveal whether an address is registered; 6-digit codes die after 5 wrong guesses and work once; resends are throttled; a 200 KB
  password is refused fast; look-alike and injected email domains are refused; session cookies are `HttpOnly`,
  `SameSite=Lax`, and in production `Secure` (with HSTS); tokens are 256-bit random and stored only as keyed hashes; sign-out
  and password reset revoke sessions on the server; a token in a header or URL is ignored.
- **Cross-site attacks:** every changing request needs the app header, so cross-site forms and `text/plain` posts are refused;
  no CORS access is granted to other origins; no state change through GET.
- **Authorization:** employees cannot reach any admin route; company admins cannot reach platform routes; an admin cannot act
  on another company's people, vehicles or plates even with a forged `?companyId=`; nobody can make themselves or others a
  platform admin; privileged fields in profile updates or sign-up are rejected; signed-out access to every private route is
  refused.
- **Tenant isolation and object access:** another company's employee cannot see, request or search this company's rides,
  photos or reports; coworkers cannot edit, delete, cancel or answer other people's vehicles, rides, requests, weekly rides or
  notifications.
- **Injection and input handling:** NoSQL operators in bodies and queries, regex and wildcard search input, malformed ids,
  `__proto__` pollution, broken or 100 KB or deeply nested JSON, wrong content types, absurd paging values, scripted SVG and fake
  photos all end in a clean 4xx, never a crash or a leak. Markup stored in profile fields is inert text served as JSON only.
- **Privacy rules:** admins never see phone numbers, emergency contacts or commute areas; area totals appear only for groups of
  5+; plates are masked, and revealing one is written to an audit log that cannot be edited through the API; riders never see
  other riders, emails, phones or full plates; live location is limited to participants and the ride window; ratings need a
  completed shared ride.
- **Abuse and logic:** you cannot request your own ride, twice, or with a foreign vehicle or area; bad seat counts and dates are
  refused; 8 simultaneous accepts for 1 seat confirm exactly one; report flooding is limited; suspension cuts off a person at
  once; a person pending deletion is signed out; deleting needs the password.
- **Headers and errors:** CSP, framing, nosniff, no-referrer, no `X-Powered-By`, `Cache-Control: no-store` on every answer, JSON
  errors without stack traces or server paths, TRACE off.
- **Production mode:** the development inbox does not exist; static-file traversal attempts only ever return the website page;
  no secrets or source maps in the website bundle.
- **Mobile app (Android):** no certificate-check bypass, no token logging, session token in Android Keystore-backed storage,
  cloud backup off, cleartext traffic allowed only in debug builds, only the launcher activity and the standard Firebase and
  AndroidX receivers exported, requested permissions are exactly the declared ones (no background location).
- **Repository:** no keys, tokens or passwords in our code; real `.env` files are git-ignored and only the examples are committed.

## Accepted risks and recommendations

| Risk | Why it is accepted, and what would reduce it |
|---|---|
| **Account lockout can be used to annoy a colleague.** Five wrong passwords lock an account for 15 minutes, and email addresses at a company are guessable. | Standard trade-off; resetting the password unlocks. The new per-account-and-address limit means one person cannot lock many accounts. To reduce further: lock per device or address rather than per account, or notify the owner by email. |
| No multi-factor sign-in for admins. | The most valuable accounts. Strongly recommended before launch: an emailed code or authenticator app on admin sign-in. |
| Sign-up says "your company isn't on CommuteX yet" for unknown domains. | Needed for a helpful message; it reveals which company domains are customers. Low risk. |
| `style-src 'unsafe-inline'` in the Content-Security-Policy. | The website's React components use inline styles. Scripts are strictly `'self'`, which is what matters for XSS. |
| A push token can be re-registered by another signed-in account. | By design (signing in as someone else on one phone). It grants no access to data; a leaked token would let someone's notifications reach a phone, not read anything. |
| Two discontinued, unused-on-mobile Dart packages (`flutter_secure_storage_macos`, `js`). | Not security advisories; macOS and old web interop only. Update when the packages' parents do. |
| No CAPTCHA, no web application firewall, no bot protection. | Rate limits and lockout cover credential guessing. Add Cloudflare or similar in front if abuse appears. |

## What was not tested (needs you or an outside specialist)

- **Infrastructure:** TLS configuration of your real domain, database network exposure (Atlas IP allow-list, no public open
  ports), host hardening, secrets management, backups. See [OPERATIONS.md](OPERATIONS.md).
- **Email security:** SPF, DKIM and DMARC on the sending domain; whether sign-up codes land in the inbox.
- **The mobile app binary:** reverse engineering, rooted-device behaviour, certificate pinning (not implemented), and iOS.
  The Android release build (R8 shrinking) has not been built or run.
- **Firebase and Google Play configuration**, which do not exist yet.
- **Volumetric denial of service**, social engineering and physical attacks.
- **Legal and privacy compliance** (India's DPDP Act): a lawyer's review.

Commission an **independent penetration test** once the system is deployed on its real domain, and again after major changes.

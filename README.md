<div align="center">

<img src="store/play-icon-512.png" alt="CommuteX logo" width="96" height="96">

# CommuteX

**Corporate commute pooling for India.** Employees of the same company share rides to the office.

*Your daily commute, shared with trusted coworkers.*

### [Try the live demo →](https://commutex-lemon.vercel.app) &nbsp;·&nbsp; [📲 Install the app](https://commutex-lemon.vercel.app/install)

The demo runs the website and the API together. On the sign-in page, pick a sample coworker or the company admin to get in
with one click, or sign up with any made-up `@acme.test` address (the code appears on screen). It is shared: every visitor
sees and can change the same sample data, so do not enter real personal details.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)
![Flutter](https://img.shields.io/badge/Flutter-3.50-02569B?logo=flutter&logoColor=white)

[![CI](https://github.com/Officialshivam136/commutex/actions/workflows/ci.yml/badge.svg)](https://github.com/Officialshivam136/commutex/actions/workflows/ci.yml)
[![Mobile app](https://github.com/Officialshivam136/commutex/actions/workflows/mobile.yml/badge.svg)](https://github.com/Officialshivam136/commutex/actions/workflows/mobile.yml)

<br>

<img src="docs/screenshots/web-landing.png" alt="CommuteX landing page" width="820">

</div>

---

## Contents

- [Overview](#overview)
- [Live demo](#live-demo)
- [Screenshots](#screenshots)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Install as an app](#install-as-an-app-pwa)
- [Mobile app](#mobile-app)
- [Quality checks](#quality-checks)
- [Deployment](#deployment)
- [Security and privacy](#security-and-privacy)
- [Project status](#project-status)
- [License](#license)

## Overview

CommuteX lets a company's employees offer and join rides with each other. Membership is tied to the work email domain,
each company sets its own policies, and no money passes through the platform. It ships as a website, an Android and iOS
app, and one API that serves both.

## Live demo

Taken from [the running demo](https://commutex-lemon.vercel.app); the phone views are a desktop browser at phone size.

| One-click sample accounts | Install page |
|:---:|:---:|
| <a href="https://commutex-lemon.vercel.app/login?demo=1"><img src="docs/screenshots/web-demo-sign-in.png" alt="Sign-in page with sample accounts for a driver, a rider and the company admin"></a> | <a href="https://commutex-lemon.vercel.app/install"><img src="docs/screenshots/web-install.png" alt="Install page with the Install app button and a shareable link"></a> |

| Home on a phone | Install on a phone | Signed in |
|:---:|:---:|:---:|
| <img src="docs/screenshots/phone-landing.png" alt="Live site home page at phone size with the Install app button" width="250"> | <img src="docs/screenshots/phone-install.png" alt="Install page at phone size" width="250"> | <img src="docs/screenshots/phone-home.png" alt="Member home at phone size with bottom navigation" width="250"> |

## Screenshots

All people and data shown are fictional development samples.

### Website

| Home | Find a ride |
|:---:|:---:|
| <img src="docs/screenshots/web-home.png" alt="Member home with upcoming rides"> | <img src="docs/screenshots/web-find-rides.png" alt="Ride search with a map of pickup areas"> |
| **Ride details** | **Company admin** |
| <img src="docs/screenshots/web-ride-details.png" alt="Ride route, seat request and safety actions"> | <img src="docs/screenshots/web-admin.png" alt="Company admin overview"> |

### Mobile app (Android)

| Sign in | Home | Rides |
|:---:|:---:|:---:|
| <img src="docs/screenshots/mobile-sign-in.png" alt="Mobile sign-in screen" width="260"> | <img src="docs/screenshots/mobile-home.png" alt="Mobile home screen" width="260"> | <img src="docs/screenshots/mobile-rides.png" alt="Mobile list of open rides" width="260"> |

## Features

| Area | What you get |
|---|---|
| **Accounts** | Work-email sign-up with a 6-digit code, optional admin approval per company, password reset, profile with photo and emergency contact, account deletion with a 7-day grace period |
| **Commute** | Vehicles (cars, and two-wheelers where the company allows), usual commute per direction from a named pickup area, never a home address |
| **Rides** | One-off and weekly rides, search, "suits your commute" recommendations, seat requests, accept, decline and cancel, a suggested cost share (no payments) |
| **Notifications** | In-app, push on mobile, and email for important events |
| **Safety** | Emergency page (112 first), report and block, private ratings, opt-in live location limited to one ride and its people |
| **Company admin** | Privacy-safe totals, people approval and suspension, vehicle document checks, offices, pickup areas, policies, safety reports, audit log |
| **Platform admin** | Add companies and email domains, appoint the first admin, suspend a company |

## Tech stack

| Part | Technology | Folder |
|---|---|---|
| Website | React 19, TypeScript, Vite, React Router, Leaflet | [`frontend/`](frontend/) |
| API | Node.js, Express 5, MongoDB with Mongoose, Zod, Nodemailer | [`server/`](server/) |
| Mobile app | Flutter, Riverpod, go_router, dio, Firebase Cloud Messaging | [`lib/`](lib/), [`android/`](android/), [`ios/`](ios/) |
| Delivery | Docker, Docker Compose, GitHub Actions | [`Dockerfile`](Dockerfile), [`deploy/`](deploy/), [`.github/`](.github/) |

```text
 Website (React)  ─┐
                   ├──►  API (Express)  ──►  MongoDB
 Mobile (Flutter) ─┘          │
                              ├──►  SMTP email
                              └──►  Firebase push
```

## Getting started

**Requirements:** Node.js 22.9 or newer. No database install is needed for development.

```bash
# 1. API on http://localhost:4000, with its own development database and sample data
cd server
npm install
npm run dev
```

```bash
# 2. Website on http://localhost:5173 (in a second terminal)
cd frontend
npm install
npm run dev
```

Sign up with any `@acme.test` address (the code appears on screen in development), or use a sample account with the
password `Demo-Commute-2026`:

| Account | Role |
|---|---|
| `priya@acme.test` | Drives and rides |
| `meera@acme.test` | Rides |
| `admin@acme.test` | Company admin, at `/admin` |
| `platform@acme.test` | Platform admin |

These accounts exist only in development sample data.

To run the website without any server, on in-browser sample data, set `VITE_API_MODE=demo`. Admin tools, weekly rides,
notifications and safety features need the server. More detail: [server](server/README.md), [website](frontend/README.md).

## Install as an app (PWA)

Open [commutex-lemon.vercel.app/install](https://commutex-lemon.vercel.app/install). On Android and on desktop Chrome or
Edge, press **Install app** (or use the browser menu). On iPhone, open it in Safari and choose **Share → Add to Home
Screen**. The installed app opens full screen; it needs a connection, and shows an offline page without one.

## Mobile app

```bash
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000   # Android emulator; 10.0.2.2 is your computer
```

Release builds require an `https://` API address. To preview the Flutter web build against a local API:

```bash
flutter build web
node serve_web.js        # http://localhost:5180
```

Publishing to Google Play (signing, Firebase, the bundle workflow and Play Console forms) is covered in
[docs/PLAY_STORE.md](docs/PLAY_STORE.md). iOS compiles in CI; App Store release is not set up.

## Quality checks

```bash
cd server   && npm run format:check && npm run typecheck && npm test
cd frontend && npm run format:check && npm run lint && npm test && npm run build
flutter analyze && flutter test
```

GitHub Actions runs the server, website, Docker image, smoke and security checks on every push to `main` and on pull
requests ([`ci.yml`](.github/workflows/ci.yml)), and the Flutter checks and Android bundle in
[`mobile.yml`](.github/workflows/mobile.yml).

## Deployment

Production needs a MongoDB database (for example MongoDB Atlas), an SMTP email provider, a domain with HTTPS and a host
that runs the Docker image. The server refuses to start in production without a database, a random `TOKEN_SECRET`,
real email and the site's public address.

| Guide | Covers |
|---|---|
| [Deployment](docs/DEPLOYMENT.md) | Environment variables, Docker, first company and admin |
| [Operations](docs/OPERATIONS.md) | Staging, monitoring, backups |
| [Play Store](docs/PLAY_STORE.md) | Signing, release and store listing |

## Security and privacy

- Company admins never see phone numbers, emergency contacts, home areas, trips or live locations.
- Coworkers see registration numbers partly masked; an admin reveal is written to the audit log.
- Live location is off by default, shared only with one ride's people, and deleted when it stops.
- CommuteX has no emergency response team and says so; the emergency page points to 112.
- A verified work mailbox is not presented as proof of employment unless the company chose that policy.

Threat review, fixes, accepted risks and what is still untested: [docs/SECURITY.md](docs/SECURITY.md). The attack
harness [`tools/pentest.mjs`](tools/pentest.mjs) runs in CI.

**Please report vulnerabilities privately** to the repository owner rather than in a public issue.

## Project status

Pre-launch. Before real rides:

- [ ] Legal review of the [privacy policy and terms](docs/legal/) (currently drafts)
- [ ] Insurance review for private ride sharing
- [ ] Named safety-report reviewers at each company
- [ ] Open facts in [OPEN_QUESTIONS.md](docs/legal/OPEN_QUESTIONS.md)
- [ ] Production database, email, hosting and Firebase setup
- [ ] Push notifications and live location tested on real phones

## License

Copyright © 2026 Shivam Singh. All rights reserved. See [LICENSE](LICENSE).

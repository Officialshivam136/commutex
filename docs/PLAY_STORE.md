# Publishing the CommuteX app on Google Play

The Flutter app in `lib/` is the Android and iOS app. It talks to the same API as the website, so **deploy the server first**
([DEPLOYMENT.md](DEPLOYMENT.md)): the app needs a public `https://` address.

## What is built, and what is not

| | Status |
|---|---|
| App features: sign-up/in, profile and photo, vehicles, commute, find/offer rides, **weekly rides**, seat requests, notifications, ratings, report and block, emergency page, **live location (opt-in, foreground only)**, account deletion | Built; 400+ automated app tests |
| **Push notifications** (server sends through Firebase Cloud Messaging; app registers the phone and opens the right screen on tap) | Built and tested with fakes. **Needs your Firebase project** to work for real (step 3) |
| Admin tools (people, vehicles, reports, audit) | **Website only**: company admins use `/admin` on a computer |
| Android release build (signed bundle, icon, permissions) | Configured; built by GitHub Actions (`.github/workflows/mobile.yml`). Not built on the author's PC (see "Not verified") |
| iOS | Project exists and the app compiles for iOS in CI, but **App Store release is not set up** (needs a Mac, an Apple Developer account and signing) |

## One-time setup

### 1. Accounts you need
- **Google Play Console** developer account (one-time registration fee; identity verification takes a few days). Personal
  accounts created recently must run a **closed test with a minimum number of testers for a minimum number of days** before
  they can publish to production. Check the Play Console for the current numbers and start this early.
- A **Firebase** project (free) for push notifications.
- The server running on a public HTTPS address (`API_BASE_URL`).

### 2. Choose the app ID now
The app ID (`com.commutex.commutex`, set in `android/app/build.gradle.kts` and the iOS project) **cannot be changed after the
first upload**. If you want an ID based on your own domain (for example `com.yourcompany.commutex`), change it before the
first upload, in both places, and in the Firebase app you register in step 3.

### 3. Firebase (push notifications)
1. console.firebase.google.com > Add project (analytics can stay off).
2. Add an **Android app** with the app ID above. Download **`google-services.json`**. Do not commit it.
3. Project settings > **Service accounts** > Generate new private key. This JSON goes in the **server** as
   `FCM_SERVICE_ACCOUNT_JSON` (one line). With it set, the server logs `[push] Firebase Cloud Messaging is on`.
4. For iOS later: add an iOS app, upload an APNs key (Apple Developer account), and add `GoogleService-Info.plist`.

Without these the app still works; it just has no push (the bell and in-app notifications keep working).

### 4. Create the upload key
Google signs what users download; you sign what you upload with an **upload key**. Keep it and its passwords safe: losing it
means going through Google's key-reset process.

```powershell
keytool -genkeypair -v -keystore upload-keystore.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

Back the `.jks` file up somewhere safe (a password manager's file storage). **Never commit it.**

### 5. GitHub secrets and variable
Repository > Settings > Secrets and variables > Actions.

| Name | Kind | Value |
|---|---|---|
| `API_BASE_URL` | Variable | `https://commute.yourcompany.com` (must be `https://`) |
| `ANDROID_KEYSTORE_BASE64` | Secret | the keystore, base64: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload-keystore.jks"))` |
| `ANDROID_KEYSTORE_PASSWORD` | Secret | the keystore password |
| `ANDROID_KEY_PASSWORD` | Secret | the key password |
| `ANDROID_KEY_ALIAS` | Secret | `upload` |
| `GOOGLE_SERVICES_JSON_BASE64` | Secret (optional) | `google-services.json`, base64 (omit and the app has no push) |
| `PLAY_SERVICE_ACCOUNT_JSON` | Secret (optional) | a Play Console API service account, to upload automatically (see below) |

### 6. Build a release
Push a tag (the version comes from `pubspec.yaml`; the build number is the workflow run number, so it always goes up):

```powershell
git tag app-v1.0.0
git push origin app-v1.0.0
```

The **Mobile app** workflow runs analyze and tests, then builds the signed bundle and attaches it as the artifact
`commutex-release-aab`. Download it from the workflow run. The workflow refuses to build without `https://` and the signing
secrets, so a debug-signed bundle can never be produced by mistake.

Automatic upload: create a service account in Google Cloud, invite its email in Play Console > Users and permissions with
release access, and store its JSON as `PLAY_SERVICE_ACCOUNT_JSON`. The workflow then uploads to the **internal testing** track
as a draft. The very first upload must be done by hand in the Play Console.

## Play Console: the forms

Create the app (name **CommuteX**, free, app not game). Then:

- **Release**: Testing > Internal testing > create release > upload the `.aab`. Accept **Play App Signing**.
- **Store listing**: short and full description (drafts in [store/listing.md](store/listing.md)), app icon
  `store/play-icon-512.png`, feature graphic `store/feature-graphic-1024x500.png` (a plain placeholder: have it designed),
  and **at least two phone screenshots**, which you take from the running app.
- **Privacy policy**: `https://YOUR-DOMAIN/privacy`. The full draft with its blanks is in [legal/PRIVACY_POLICY.md](legal/PRIVACY_POLICY.md); terms in [legal/TERMS_OF_USE.md](legal/TERMS_OF_USE.md). Both need a lawyer's review, and the website and app text must match the final versions.
- **Account deletion** (Data safety > Delete account URL): `https://YOUR-DOMAIN/delete-account`. The app also has an
  in-app path: Account > Delete my account.
- **App access**: the app needs a work-email account. Give reviewers a **test account**: create a company for them and an
  account (see DEPLOYMENT.md "First start"), and enter its email and password in App access.
- **Ads**: none. **Target audience**: 18 and over. **Content rating**: complete the questionnaire (no violence, no
  user-to-user chat; users can report and block).
- **Category**: Maps and navigation, or Auto and vehicles.
- **Permissions**: location is **foreground only**, used only when someone turns on "Share my location" for a ride. There is
  **no background location**, so no background-location declaration is needed. Notifications permission is optional.

### Data safety form (answers that match the app)

Data is **encrypted in transit** (HTTPS). People can **request deletion** (above). Nothing is sold; nothing is shared with
third parties for advertising. Firebase Cloud Messaging receives only a device token and notification text for delivery.

| Data | Collected | Why | Optional? |
|---|---|---|---|
| Email address | Yes | Account, sign-in, important ride emails | No |
| Name | Yes | Shown to coworkers on rides | No |
| Phone number, emergency contact | Yes | Emergency page (shown only to the owner) | Yes |
| Photos (profile photo) | Yes | Shown to coworkers if the person chooses | Yes |
| Precise location | Yes, only when sharing is switched on | Shown to the people on that ride, deleted when sharing stops | Yes |
| User-generated content (reports, ratings, notes) | Yes | Safety, reviewed by the company's admins | Yes |
| Device identifier (push token) | Yes | Delivering notifications | Yes |
| App activity (rides offered, seats requested) | Yes | The service itself | No |

Reconfirm each answer against the final app before you submit; the Play Console's wording changes.

## Releasing to everyone
Internal testing (your team) > Closed testing (the required testers, for the required days) > Production, with a staged rollout
(for example 20%, then 100%). Raise the version in `pubspec.yaml` for each release (`version: 1.0.1+2`; the number after `+` is
overridden by the workflow).

## Not verified, and why

- **The Android bundle has not been built on the author's computer.** Its Android SDK lacks the command-line tools, and the SDK
  licences have to be accepted by you (`flutter doctor --android-licenses`). The first build happens in GitHub Actions, so
  expect to fix small things on the first run.
- **Push on a real phone** (needs your Firebase project), **live location on a real phone**, and **the release signing** have
  not been exercised. Everything around them is covered by tests with fakes.
- **iOS** builds are only compile-checked in CI.
- **Google Play policy review** decisions are Google's. The listing text and data-safety table here are drafts to check.

## Day-to-day
- Run the app against a local server: `flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000` (Android emulator).
- Tests: `flutter analyze && flutter test`.
- Redraw the icons after changing the brand: `node tools/make-icons.mjs && dart run flutter_launcher_icons`.

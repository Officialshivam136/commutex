# CommuteX Privacy Policy

> **DRAFT for legal review. Not legal advice.** Written to match exactly what the CommuteX system does today. Text in
> **[BRACKETS]** is a fact only the business can supply. Have a lawyer familiar with India's Digital Personal Data Protection
> Act, 2023 (DPDP Act) and its rules review it before launch, and re-check it whenever the product changes.

**Last updated:** [DATE] **Version:** [1.0]

## 1. Who we are

CommuteX is a service that helps employees of the same company share their commute to work. It is run by **[LEGAL NAME OF
OPERATOR]**, **[REGISTERED ADDRESS]** ("**we**", "**us**"). For the personal data described here, we decide why and how it is
used (a "Data Fiduciary" under the DPDP Act) **[confirm with your lawyer whether your customer companies are joint Data
Fiduciaries, and say so here]**.

**Grievance Officer / contact for privacy questions:** [NAME], [EMAIL], [PHONE], reply within [X] days.

## 2. The short version

- CommuteX is for **employees of companies that have joined**. We do not let strangers in and we do not show public listings.
- You choose a **neighbourhood**, never a home address. We never ask for your home address.
- We do **not** sell your data, show advertising, or use your data to profile you for advertisers.
- **No money passes through CommuteX.** There are no payments, fares or commissions.
- **Live location** is off by default. It is shared only if you switch it on for one ride, only with the other people on that ride,
  only from 30 minutes before departure to 3 hours after, and only while the ride screen is open. It is deleted when you stop.
- Your company's administrators can see names, work emails, account status, vehicles and safety reports. They **cannot** see
  your phone number, emergency contact, home area, trips or location.
- You can **delete your account** at any time, from the app or the website.

## 3. What we collect, and why

| What | Why we need it | Required? |
|---|---|---|
| **Work email address** | Create and verify your account; send sign-in codes and important ride emails | Yes |
| **Password** (kept only as a one-way scrypt hash) | Sign you in | Yes |
| **Name, designation, how you plan to use CommuteX** (drive, ride, both) | Show coworkers who they are riding with; decide what you can do | Yes |
| **Phone number** | Optional, for your own convenience. Never shown to coworkers or your company | No |
| **Emergency contact** (name, phone) | Shown only to you, so you can call them from the Emergency page | No |
| **Profile photo** | Shown to coworkers if you choose "show my photo" | No |
| **Commute preferences**: your office, a pickup **area** (a neighbourhood from your company's list), usual times and days | Suggest rides that fit you | If you want suggestions |
| **Vehicle details**: make, model, colour, registration number, seats; and, if your company verifies you, **that a company admin checked your driving licence, registration and insurance, who did, when, and the insurance end date** (no copies of documents are stored) | Let riders recognise the vehicle; let your company verify it and stop rides when insurance expires. Coworkers see only the last 4 characters of the number | If you drive |
| **Rides you offer or ask for**, weekly rides, seat requests and their answers | Run the service | Yes, if you use rides |
| **Ratings** you give and receive; **reports** you send; **people you block** | Safety and quality | Optional |
| **Live location** (latitude, longitude, accuracy, time) | Show the people on your ride where you are, if you choose to share | No |
| **Notifications** (the notices in the app) | Tell you about seat requests and ride changes | Yes |
| **Push notification token** (mobile app) | Let notices reach your phone through Google's Firebase Cloud Messaging. Deleted when you sign out | No |
| **Sign-in and security data**: session token (stored only as a keyed hash), failed-attempt counts | Keep your account secure | Yes |
| **Technical logs**: time, request type, result, your internal account id, a request id | Security and fixing faults. They do not contain your password, codes, or message contents **[confirm what your host also logs, such as IP addresses, and add it here]** | Yes |

We do **not** collect: your home address, contacts, calendar, camera roll beyond a photo you choose, microphone, device
advertising id, or background location.

## 4. Who can see what

| | Coworkers | People on your ride | Your company's admins | CommuteX staff |
|---|---|---|---|---|
| Name, designation, photo (if shown) | Yes | Yes | Yes | Only as needed to run and support the service |
| Work email | No | No | Yes | As above |
| Phone, emergency contact | No | No | **No** | **No** [confirm: not accessible in normal operation] |
| Commute area and times | Rides you offer show their areas and times | Yes | **No** | As above |
| Vehicle | Make, model, colour, last 4 characters of the plate | Same | Make, model, colour, masked plate; a full plate only on request, which is **recorded** in an audit log | As above |
| Live location | No | **Yes, while you share** | **No** | **No** |
| Ratings | Only a driver's average, once there are at least 3 | Same | Comments you add are visible to admins | As above |
| Reports | No | No | **Yes**: the report, the person who sent it and the person it is about | As above |

Company administrators also see **totals** (for example rides offered), and a neighbourhood appears in them only when at
least 5 different people are in it, so no individual can be picked out.

## 5. Who we share data with (our service providers)

We use these providers to run the service. They act on our instructions and may process data only for that purpose. **[Confirm
the real names and locations once chosen; remove any you do not use.]**

| Provider | What for | Data involved | Location |
|---|---|---|---|
| **[MongoDB Atlas]** | Database | All account and ride data | [India (Mumbai) region] |
| **[Hosting provider]** | Runs the CommuteX server | All data passing through the server | [Region] |
| **[Email provider]** | Sends sign-in codes and ride emails | Your email address and the message | [Region] |
| **Google Firebase Cloud Messaging** | Delivers push notifications to the mobile app | Push token, notification text | Global |
| **Google Play / Apple App Store** | Distribute the app | Whatever they collect from you under their own terms | Global |
| **OpenStreetMap tile servers** (website maps) | Draw map images | Your internet address and the map area shown, but not who you are | Global |

We also disclose data **where the law requires it** (for example a lawful order from a court or authority), and to protect
someone's safety where the law allows. We do not sell or rent personal data.

## 6. How long we keep data

| Data | Kept for |
|---|---|
| Account, profile, vehicles, commute, rides, weekly rides | While your account exists, then deleted (see section 8) |
| Live location | Until you stop sharing, you leave the ride screen, or 3 hours after departure, whichever is first; it is then deleted |
| Sign-in codes | 15 minutes |
| Sessions (stay signed in) | Up to 30 days, or until you sign out |
| Notifications | 90 days |
| Push tokens | Until you sign out, or 60 days without use |
| Safety reports and the company's audit log | **[X years]**, because they may be needed for safety, legal claims or investigations. A report keeps your name only as it was when sent |
| Technical logs | **[X days]** |
| Backups | Up to **[X days]**; deleted data disappears from backups as they expire |

## 7. Your rights

Under the DPDP Act you can ask us to: **see** the personal data we hold about you and how it is used; **correct** or complete
it; **erase** it; **withdraw consent**; and **nominate** someone to exercise these rights for you if you die or cannot. You can
also **complain** to us (section 1), and if we do not resolve it, to the **Data Protection Board of India**.

Most of this you can do yourself: edit your profile in **Account**, hide or remove your photo, and delete your account.
For anything else write to **[PRIVACY EMAIL]**. We may need to confirm it is you. We will answer within **[X days]**.

## 8. Deleting your account

Choose **Account > Delete my account** (app or website) and enter your password. Then:

1. You are signed out everywhere at once. Rides you offered and seats you held are cancelled, and the people on them are told.
2. Any live location is deleted immediately.
3. You have **7 days** to change your mind: sign in and choose **Keep my account**.
4. After 7 days your profile, photo, phone number, emergency contact, vehicles, commute, weekly rides, notifications and the
   ratings you gave are **permanently deleted**.
5. We may keep **safety reports** and the **audit log** as described in section 6, and rides stay in other people's history
   without your vehicle details.

If you cannot sign in, use **Forgot password** first, or ask your company's admin. Page: **[https://YOUR-DOMAIN/delete-account]**.

## 9. Security

Passwords are stored as slow, salted one-way hashes. Connections use HTTPS. Sessions are random tokens kept only as keyed hashes
and stored on your phone in the Android Keystore or iOS Keychain. Access to data is separated by company and checked on every
request. Admin actions, and every time a full vehicle plate is viewed, are written to an audit log. We test our own security and
fix what we find. No system is perfectly secure; if a breach affects your data we will tell you and the Data Protection Board
as the law requires **[confirm process and timelines with your lawyer]**.

## 10. Children

CommuteX is for working adults. You must be **18 or older**. We do not knowingly collect data from anyone younger.

## 11. Where your data is processed

Our servers are in **[India]**. Some providers (for example Google Firebase) process data outside India. **[Confirm with your
lawyer that this is permitted for your data and that nothing on the Indian government's restricted-country list is involved.]**

## 12. Changes

If we change this policy in a way that matters, we will tell you in the app before it takes effect and, where the law requires,
ask for your consent again. The date at the top shows the current version.

## 13. Consent

By creating an account you confirm you have read this policy and agree to the processing it describes. Optional things (phone,
emergency contact, photo, live location, push notifications) are only used if you switch them on, and you can switch them off
again at any time.

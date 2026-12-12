import { Link } from 'react-router-dom';

/**
 * The privacy notice and terms of use. They mirror docs/legal/PRIVACY_POLICY.md and docs/legal/TERMS_OF_USE.md, which hold the
 * full drafts with the blanks that still need the business's details. Both are drafts awaiting legal review and say so.
 */

function Draft() {
  return (
    <p className="banner banner-warning" role="note" style={{ margin: 0 }}>
      <span>
        <strong>Draft.</strong> Awaiting legal review. It describes what CommuteX does today and will be replaced by the
        final version before launch.
      </span>
    </p>
  );
}

export function PrivacyNotice() {
  return (
    <section className="section">
      <div className="container prose">
        <span className="eyebrow" style={{ alignSelf: 'flex-start' }}>
          Privacy notice
        </span>
        <h1>How CommuteX uses your information</h1>
        <Draft />

        <h2>The short version</h2>
        <ul>
          <li>
            CommuteX is for employees of companies that have joined. There are no public listings and no strangers.
          </li>
          <li>You choose a neighbourhood. We never ask for your home address.</li>
          <li>We do not sell your data and we show no advertising.</li>
          <li>No money passes through CommuteX: no payments, fares or commissions.</li>
          <li>
            Live location is off unless you switch it on for one ride, and then only the people on that ride see it, for
            a limited time.
          </li>
          <li>
            Your company&apos;s admins cannot see your phone number, emergency contact, home area, trips or location.
          </li>
          <li>You can delete your account whenever you like.</li>
        </ul>

        <h2>What we collect, and why</h2>
        <ul>
          <li>
            <strong>Needed to run your account:</strong> your work email; a password (kept only as a one-way hash); your
            name, your role and how you plan to use CommuteX; sign-in and security data.
          </li>
          <li>
            <strong>Needed for rides:</strong> your office, a pickup <em>area</em> and your usual times; your vehicle
            details (make, model, colour, registration number, seats) if you drive, and, where your company verifies
            drivers, a record that an admin checked your licence, registration and insurance, and the insurance end date
            (no copies of documents); the rides you offer or ask for, weekly rides, and the answers to requests; the
            notices we show you.
          </li>
          <li>
            <strong>Only if you choose:</strong> your phone number, an emergency contact (shown only to you), a profile
            photo, ratings, reports you send, people you block, live location during a ride, and a push-notification
            token in the mobile app.
          </li>
          <li>
            <strong>Technical logs</strong> of requests (time, type, result, your internal account number) for security
            and fixing faults. They do not hold passwords, codes or message contents.
          </li>
        </ul>
        <p>
          We do not collect your home address, contacts, calendar, microphone, advertising id, or background location.
        </p>

        <h2>Who can see what</h2>
        <ul>
          <li>
            Coworkers see your name, role, photo (unless you hide it), and for rides the areas, times and vehicle.
          </li>
          <li>Registration numbers are shown to others as the last four characters only.</li>
          <li>
            Company admins see names, work emails, account status, vehicles and the safety reports sent to them. They
            see totals, and an area shows in them only when at least 5 people are in it. A full registration number is
            shown to an admin only on request, and every time is recorded in an audit log.
          </li>
          <li>
            A driver&apos;s average rating is shown once they have at least 3 ratings. Comments you add are seen only by
            admins.
          </li>
        </ul>

        <h2>Live location</h2>
        <p>
          It works only after you turn it on for one ride, only with the people on that ride, only from 30 minutes
          before departure to 3 hours after, and only while the ride screen is open. When you stop, leave the screen or
          the window ends, the saved position is deleted. Company admins cannot see it. The website maps are drawn from
          OpenStreetMap map images; to show one, your browser asks the map server for the images of the area on screen,
          so that server sees your internet address and the area, not who you are.
        </p>

        <h2>Who we share data with</h2>
        <p>
          Only the service providers that run CommuteX for us (our database and hosting, email delivery, and
          Google&apos;s Firebase for push notifications in the mobile app), and when the law requires it. We do not sell
          or rent personal data.
        </p>

        <h2>How long we keep it</h2>
        <ul>
          <li>Your account data: while your account exists.</li>
          <li>Live location: until you stop, leave the ride screen, or 3 hours after departure.</li>
          <li>Sign-in codes: 15 minutes. Stay-signed-in sessions: up to 30 days. Notifications: 90 days.</li>
          <li>Push tokens: until you sign out, or 60 days without use.</li>
          <li>Safety reports and the admin audit log: kept for a limited period for safety and legal reasons.</li>
        </ul>

        <h2>Your rights</h2>
        <p>
          You can ask to see, correct or erase your personal data, withdraw consent, and make a complaint. Most of this
          you can do yourself in <strong>Account</strong>. For anything else, write to the privacy contact on the final
          version of this notice.
        </p>

        <h2>Deleting your account</h2>
        <p>
          Choose <strong>Account &gt; Delete my account</strong>. You are signed out at once; rides you offered and
          seats you held are cancelled and the people on them told; live location is deleted immediately. You have 7
          days to change your mind (sign in and choose Keep my account); after that your profile, photo, phone number,
          emergency contact, vehicles, commute, weekly rides, notifications and the ratings you gave are permanently
          deleted. See <Link to="/delete-account">how to delete your account</Link>.
        </p>

        <h2>Security</h2>
        <p>
          Connections use HTTPS. Passwords are stored as slow, salted one-way hashes. Sessions are random tokens, kept
          only as hashes on our side and in the phone&apos;s secure storage on yours. Each company&apos;s data is kept
          apart and checked on every request. We test our own security.
        </p>

        <h2>Children</h2>
        <p>CommuteX is for working adults aged 18 or over.</p>

        <p className="muted small">
          By creating an account you confirm you have read this notice. Optional things are used only if you switch them
          on, and you can switch them off again. See also the <Link to="/terms">terms of use</Link> and{' '}
          <Link to="/safety">safety</Link>.
        </p>
      </div>
    </section>
  );
}

export function TermsOfUse() {
  return (
    <section className="section">
      <div className="container prose">
        <span className="eyebrow" style={{ alignSelf: 'flex-start' }}>
          Terms of use
        </span>
        <h1>Using CommuteX</h1>
        <Draft />

        <h2>1. What CommuteX is, and is not</h2>
        <p>
          CommuteX is an introduction and coordination tool that helps employees of the same company find coworkers
          going the same way and arrange to share a commute. It is <strong>not</strong> a taxi or ride-hailing service,
          it does not provide or operate any vehicle, it is not anyone&apos;s employer or insurer, and it is{' '}
          <strong>not an emergency service</strong>: it cannot send help. In an emergency call <a href="tel:112">112</a>
          . Each ride is arranged directly between the people involved.
        </p>

        <h2>2. Who can use it</h2>
        <p>
          You must be 18 or over, work for a company that has joined CommuteX, and give true information. Your company
          decides who may join. A work email address shows you can receive mail at your company&apos;s domain; it is not
          proof of employment.
        </p>

        <h2>3. Your account</h2>
        <p>
          Keep your password private. You are responsible for what happens under your account. Your company or we may
          suspend an account that breaks these terms or puts people at risk.
        </p>

        <h2>4. No payments, no profit</h2>
        <p>
          CommuteX has no fares, prices, commissions or payments and holds no money. The app may show a suggested share
          of running costs (fuel and upkeep) as an estimate only. Drivers must not make a profit; people settle any
          contribution directly. Offering rides as a business is not allowed.
        </p>

        <h2>5. If you drive</h2>
        <ul>
          <li>
            You hold a valid driving licence, and the vehicle&apos;s registration, insurance and pollution certificate
            are valid.
          </li>
          <li>You follow traffic law, do not drive under the influence, and do not use a phone while driving.</li>
          <li>
            You carry no more passengers than the vehicle&apos;s legal capacity and the number you offered, and everyone
            wears a seat belt.
          </li>
          <li>On a two-wheeler you carry one pillion, and both of you wear helmets.</li>
        </ul>
        <p>
          CommuteX does not check any of this. Where your company requires it, a company administrator checks your
          licence, registration certificate and insurance, and CommuteX records that and the last day your insurance is
          valid; after that day you cannot offer rides until it is verified again. &ldquo;Verified&rdquo; means only
          that your company looked at those documents; &ldquo;Self-declared&rdquo; means only the owner&apos;s word.
          Neither is a safety guarantee.
        </p>

        <h2>6. If you ride</h2>
        <p>
          Check the driver and vehicle match the app before you get in, agree the pickup spot, use a seat belt or
          helmet, and be on time. You may leave a ride if you feel unsafe.
        </p>

        <h2>7. How everyone behaves</h2>
        <p>
          No harassment, threats or discrimination; no inappropriate or sexual behaviour; no weapons or illegal items;
          no damage to vehicles; no misuse of reports, ratings or other people&apos;s information; nothing unlawful or
          commercial.
        </p>

        <h2>8. Safety tools</h2>
        <p>
          You can report a person or ride to your company&apos;s administrators, block someone, rate people you rode
          with, and share live location with the people on your ride. Reports are read by people at your company, not by
          an emergency service, and may take time. If you are in danger, call 112 first.
        </p>

        <h2>9. Responsibility and risk</h2>
        <p>
          Sharing a journey carries the ordinary risks of road travel. To the fullest extent the law allows, CommuteX is
          not responsible for the acts, vehicles or conduct of drivers, riders or anyone else, or for accidents, injury
          or loss on a journey arranged through it, and the service is provided as is. Nothing here excludes liability
          that cannot be excluded by law. You are responsible for your own insurance: check that your motor, health and
          accident cover applies when you carry or ride with a coworker.
        </p>

        <h2>10. Ending, changes and law</h2>
        <p>
          You can delete your account at any time (<Link to="/delete-account">how</Link>). We may change these terms or
          the service and will tell you in the app first. These terms are governed by the laws of India. See also the{' '}
          <Link to="/privacy">privacy notice</Link>.
        </p>
      </div>
    </section>
  );
}

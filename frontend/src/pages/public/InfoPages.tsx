import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../components/Icon';
import { Banner, ButtonLink } from '../../components/ui';

function InfoPage({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <div className="container stack-lg">
        <div className="section-head" style={{ marginBottom: 0 }}>
          <span className="eyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          <p className="muted" style={{ fontSize: 17 }}>
            {lead}
          </p>
        </div>
        {children}
      </div>
    </section>
  );
}

export function HowItWorks() {
  const forRiders: [IconName, string, string][] = [
    [
      'search',
      'Find a ride',
      'Filter by day, morning or evening, and the area you start from. Every ride shows who is driving, when they leave and which areas they stop in.',
    ],
    [
      'seat',
      'Ask for a seat',
      'Choose the area where you will be picked up. The driver confirms, and you both see the trip in My rides.',
    ],
    [
      'wallet',
      'Share the cost',
      'Each ride shows a suggested share of fuel costs. Settle it with the driver however you like. CommuteX takes nothing.',
    ],
  ];
  const forDrivers: [IconName, string, string][] = [
    [
      'car',
      'Add your vehicle',
      'Enter the make, model and registration and confirm the safety rules. Your company may check the details.',
    ],
    [
      'plus',
      'Offer a ride',
      'Pick the day and time, the areas you will pass through in order, and how many seats are free.',
    ],
    [
      'users',
      'Accept riders',
      'Coworkers ask for a seat. You accept or decline, and can change the seats or cancel if plans change.',
    ],
  ];
  const Column = ({ title, items }: { title: string; items: [IconName, string, string][] }) => (
    <div className="card stack">
      <h2 style={{ fontSize: 22 }}>{title}</h2>
      {items.map(([icon, t, body]) => (
        <div key={t} className="row" style={{ alignItems: 'flex-start' }}>
          <span className="tile-icon">
            <Icon name={icon} size={20} />
          </span>
          <div>
            <strong>{t}</strong>
            <p className="muted small">{body}</p>
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <InfoPage
      eyebrow="How it works"
      title="Sharing the ride to work, step by step"
      lead="Whether you drive or ride, CommuteX fits around the hours you already keep. Everything happens inside your company."
    >
      <div className="grid-2">
        <Column title="If you need a ride" items={forRiders} />
        <Column title="If you drive" items={forDrivers} />
      </div>
      <div className="card stack-sm">
        <h3>Before your first ride</h3>
        <p className="muted">
          Sign up with your work email and enter the code we send. Then tell us your name and whether you drive, ride or
          both. Setting up your usual commute (area, office, times and days) helps you find rides that suit you.
        </p>
        <div>
          <ButtonLink to="/register" icon="arrowRight">
            Create your account
          </ButtonLink>
        </div>
      </div>
    </InfoPage>
  );
}

export function Safety() {
  return (
    <InfoPage
      eyebrow="Safety"
      title="Safety, honestly explained"
      lead="CommuteX helps coworkers travel together. It is not a taxi service and does not employ drivers, so here is exactly what we do, and what we don't."
    >
      <Banner tone="warning" title="In an emergency, call 112">
        CommuteX does not run an emergency response team and cannot send help. In India, dial 112 for police, fire or
        ambulance. Then call your emergency contact.
      </Banner>
      <div className="grid-2">
        <div className="card stack-sm">
          <h3>What is checked</h3>
          <ul className="stack-sm muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Every member controls an email address at your company (we send them a code).</li>
            <li>
              Your company decides who is accepted. The app says &ldquo;Approved by&rdquo; your company only when it
              has.
            </li>
            <li>Vehicles marked &ldquo;Verified&rdquo; had their registration details checked by your company.</li>
          </ul>
        </div>
        <div className="card stack-sm">
          <h3>What is not checked</h3>
          <ul className="stack-sm muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>We do not run background checks on anyone.</li>
            <li>We do not check driving licences, insurance or vehicle fitness. Drivers confirm these themselves.</li>
            <li>&ldquo;Self-declared&rdquo; vehicles have only the owner&apos;s word behind them.</li>
          </ul>
        </div>
      </div>
      <div className="grid-3">
        {[
          [
            'users',
            'Share your plans',
            'Tell a friend or family member who you are riding with and when you expect to arrive.',
          ],
          [
            'phone',
            'Keep an emergency contact',
            'Add one in your profile so their number is a tap away during a ride.',
          ],
          [
            'seat',
            'Seat belts and helmets',
            'Cars carry no more passengers than seats. On a two-wheeler, both riders wear helmets.',
          ],
          ['pin', 'Meet in public places', 'Pick-up areas are neighbourhoods. Agree a well-lit, public meeting point.'],
          [
            'flag',
            'Say if something is wrong',
            "If anything about a ride or a person worries you, tell your company's HR or security team.",
          ],
          [
            'eyeOff',
            'Your details stay private',
            'Coworkers never see your address, phone number or emergency contact.',
          ],
        ].map(([icon, title, body]) => (
          <div key={title} className="card stack-sm">
            <span className="tile-icon">
              <Icon name={icon as IconName} size={20} />
            </span>
            <h3>{title}</h3>
            <p className="muted small">{body}</p>
          </div>
        ))}
      </div>
    </InfoPage>
  );
}

export function ForCompanies() {
  return (
    <InfoPage
      eyebrow="For companies"
      title="Help your people get to work together"
      lead="CommuteX runs as a private network for your company. You decide who joins and which offices and pickup areas exist."
    >
      <div className="grid-3">
        {[
          [
            'shieldCheck',
            'You control membership',
            'Accept people by verified work email, or approve each person yourself.',
          ],
          [
            'building',
            'Your offices and areas',
            'Define your office locations and the neighbourhoods employees start from.',
          ],
          [
            'car',
            'Your vehicle policy',
            'Decide whether bike pooling is allowed and whether vehicles must be verified before offering rides.',
          ],
          [
            'eyeOff',
            'Privacy by design',
            'Admins see names, work emails and status, not home locations, phone numbers or individual trips.',
          ],
          [
            'leaf',
            'Fewer cars, less parking',
            'Shared rides mean fewer cars at your gate and lower commuting emissions.',
          ],
          [
            'wallet',
            'No fees for employees',
            'Riders and drivers settle fuel costs between themselves. We take no commission.',
          ],
        ].map(([icon, title, body]) => (
          <div key={title} className="card stack-sm">
            <span className="tile-icon">
              <Icon name={icon as IconName} size={20} />
            </span>
            <h3>{title}</h3>
            <p className="muted small">{body}</p>
          </div>
        ))}
      </div>
      <Banner tone="info" title="Before your first real rides">
        Ride sharing in private vehicles, two-wheeler pillion rides and cost sharing should be reviewed by your legal
        and insurance teams before launch. We are happy to share what we know.
      </Banner>
    </InfoPage>
  );
}

export function NotFound() {
  return (
    <section className="section">
      <div className="container stack center" style={{ alignItems: 'center' }}>
        <span
          className="state-icon"
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            background: 'var(--accent-soft)',
            color: 'var(--accent-text)',
          }}
        >
          <Icon name="route" size={28} />
        </span>
        <h1>This page took a wrong turn</h1>
        <p className="muted">The page you are looking for doesn&apos;t exist or has moved.</p>
        <ButtonLink to="/">Go to the home page</ButtonLink>
      </div>
    </section>
  );
}

export { PrivacyNotice as Privacy, TermsOfUse as Terms } from './legalPages';

export function DeleteAccount() {
  return (
    <section className="section">
      <div className="container prose">
        <span className="eyebrow" style={{ alignSelf: 'flex-start' }}>
          Your data
        </span>
        <h1>Delete your CommuteX account</h1>
        <p>You can delete your account yourself, from the website or from the app. It takes a minute.</p>
        <h2>How</h2>
        <ol>
          <li>
            Sign in to the CommuteX app or to this website, and open <strong>Account</strong>.
          </li>
          <li>
            Choose <strong>Delete my account</strong> and enter your password to confirm.
          </li>
        </ol>
        <h2>What happens</h2>
        <ul>
          <li>
            You are signed out at once. The rides you offered and the seats you held are cancelled, and the people on
            them are told.
          </li>
          <li>Your live location, if you were sharing it, is deleted immediately.</li>
          <li>
            You have <strong>7 days</strong> to change your mind: sign in again and choose{' '}
            <strong>Keep my account</strong>.
          </li>
          <li>
            After 7 days your profile, photo, phone number, emergency contact, vehicles, commute, weekly rides,
            notifications and the ratings you gave are permanently deleted.
          </li>
          <li>
            Safety reports about conduct may be kept where the law requires it, without your profile. Rides stay in the
            history of the people who rode, without your vehicle.
          </li>
        </ul>
        <h2>Can&apos;t sign in?</h2>
        <p>
          Use <Link to="/forgot-password">Forgot password</Link> to get back in, then delete your account as above. If
          your company has suspended you, ask your company admin. They can also remove you from CommuteX.
        </p>
        <p className="muted small">
          More about what we keep and why: <Link to="/privacy">privacy notice</Link>.
        </p>
      </div>
    </section>
  );
}

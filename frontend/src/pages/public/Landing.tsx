import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../components/Icon';
import { CommuteScene, VehicleArt } from '../../components/Illustrations';
import { Avatar, ButtonLink, Chip } from '../../components/ui';

const features: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'shieldCheck',
    title: 'Only your coworkers',
    body: 'Everyone signs up with their work email, and your company decides who gets in. No strangers, no public listings.',
  },
  {
    icon: 'pin',
    title: 'Areas, not addresses',
    body: 'You pick the neighbourhood you start from. Your home address is never asked for and never shown to anyone.',
  },
  {
    icon: 'wallet',
    title: 'Fair, simple costs',
    body: 'See a suggested share of fuel costs for each ride and settle it directly. CommuteX handles no money and takes no commission.',
  },
  {
    icon: 'calendar',
    title: 'Built around office hours',
    body: 'Set your morning and evening windows once. Find rides that leave when you do, in India time, on the days you go in.',
  },
  {
    icon: 'car',
    title: 'Cars and bikes',
    body: 'Offer a seat in your car, or a pillion seat on your two-wheeler where your company allows bike pooling.',
  },
  {
    icon: 'leaf',
    title: 'Fewer cars on the road',
    body: 'Every shared ride is one less car in the jam outside your office gate, and less fuel burned on the way.',
  },
];

const steps = [
  {
    title: 'Sign up with your work email',
    body: 'We send a code to your company inbox. Your company decides who is allowed in.',
  },
  {
    title: 'Set your commute',
    body: 'Choose your area, your office and when you usually leave. Add your vehicle if you drive.',
  },
  {
    title: 'Ride together',
    body: 'Find a coworker going your way and ask for a seat, or offer the empty seats in your car.',
  },
];

function HeroVisual() {
  return (
    <div className="hero-visual" aria-hidden="true">
      <CommuteScene className="hero-scene" />
      <div
        className="card stack hero-ride-card"
        style={{ boxShadow: 'var(--shadow-lg)', maxWidth: 420, marginLeft: 'auto' }}
      >
        <div className="row between">
          <div className="row">
            <Avatar name="Priya Sharma" size={44} approved />
            <div>
              <strong>Priya Sharma</strong>
              <div className="muted small">Senior Engineer</div>
            </div>
          </div>
          <Chip tone="success">2 seats left</Chip>
        </div>
        <div className="row between">
          <div>
            <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>8:30 AM</div>
            <div className="muted small">Tomorrow · Morning</div>
          </div>
          <VehicleArt category="CAR" color="White" width={110} />
        </div>
        <div className="route">
          <div className="route-stop">Indiranagar</div>
          <div className="route-stop">Marathahalli</div>
          <div className="route-stop end">
            <strong>Acme Tech Park</strong>
          </div>
        </div>
        <hr className="divider" style={{ margin: 0 }} />
        <div className="row between small">
          <span className="muted">Maruti Suzuki Swift · White</span>
          <span>
            Suggested share <strong>₹60</strong>
          </span>
        </div>
      </div>
      <div
        className="card row hero-confirm"
        style={{
          position: 'absolute',
          left: 0,
          bottom: 0,
          boxShadow: 'var(--shadow-lg)',
          padding: '12px 16px',
          maxWidth: 280,
        }}
      >
        <span className="tile-icon" style={{ width: 36, height: 36 }}>
          <Icon name="check" size={18} />
        </span>
        <div className="small">
          <strong>Seat confirmed</strong>
          <div className="muted tiny">Pickup area: Indiranagar</div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="stack-lg">
            <span className="eyebrow">
              <Icon name="sparkle" size={14} /> Office commute pooling for India
            </span>
            <h1>Your daily commute, shared with trusted coworkers.</h1>
            <p className="hero-lead">
              CommuteX matches you with people from your own company who travel your way, so you can share the drive to
              the office, split the cost fairly, and spend less time alone in traffic.
            </p>
            <div className="row-wrap" style={{ gap: 12 }}>
              <ButtonLink to="/register" size="lg" icon="arrowRight">
                Get started
              </ButtonLink>
              <ButtonLink to="/how-it-works" size="lg" variant="secondary">
                How it works
              </ButtonLink>
              <ButtonLink to="/install" size="lg" variant="secondary" icon="phone">
                Install app
              </ButtonLink>
            </div>
            <p className="muted small">
              Free for employees. Want to try it first? <Link to="/login?demo=1">Sign in as a sample coworker</Link>.
            </p>
          </div>
          <HeroVisual />
        </div>
      </section>

      <section className="section section-alt">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">Why CommuteX</span>
            <h2>Carpooling that feels like riding with a colleague, because it is.</h2>
            <p className="muted">
              Public ride-sharing apps connect you with strangers. CommuteX works inside your company, around your
              office hours, and keeps your personal details to yourself.
            </p>
          </div>
          <div className="grid-3">
            {features.map((f) => (
              <div key={f.title} className="card stack-sm">
                <div className="tile-icon">
                  <Icon name={f.icon} size={22} />
                </div>
                <h3>{f.title}</h3>
                <p className="muted">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">How it works</span>
            <h2>Three steps to your first shared ride</h2>
          </div>
          <div className="grid-3">
            {steps.map((s, i) => (
              <div key={s.title} className="stack-sm">
                <span className="step-num">{i + 1}</span>
                <h3>{s.title}</h3>
                <p className="muted">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-alt">
        <div className="container grid-2" style={{ alignItems: 'center', gap: 48 }}>
          <div className="stack">
            <span className="eyebrow">Safety and privacy</span>
            <h2>Clear about what we check, and what we don&apos;t.</h2>
            <p className="muted">
              We tell you exactly what is known about each person and vehicle: a verified work email, approval by your
              company, a vehicle your company has checked. We never call anything &ldquo;verified&rdquo; that
              isn&apos;t.
            </p>
            <div>
              <ButtonLink to="/safety" variant="secondary" icon="shield">
                Read about safety
              </ButtonLink>
            </div>
          </div>
          <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {[
              ['shieldCheck', 'Company-approved members only', 'Your employer decides who can join.'],
              ['pin', 'No home addresses', 'Rides show neighbourhoods and your office, nothing more.'],
              ['phone', 'Emergency contact on hand', 'Keep someone to call one tap away during a ride.'],
              ['eyeOff', 'Your photo, your choice', 'Hide your profile photo from coworkers at any time.'],
            ].map(([icon, title, body]) => (
              <li key={title} className="card row" style={{ alignItems: 'flex-start' }}>
                <span className="tile-icon">
                  <Icon name={icon as IconName} size={20} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <p className="muted small">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="cta-band">
            <div className="stack-sm" style={{ maxWidth: 560 }}>
              <h2 style={{ color: '#fff' }}>Ready to share tomorrow&apos;s ride?</h2>
              <p style={{ opacity: 0.9 }}>Sign up with your work email. It takes about two minutes.</p>
            </div>
            <div className="row-wrap">
              <ButtonLink to="/register" variant="secondary" size="lg">
                Create your account
              </ButtonLink>
              <ButtonLink to="/for-companies" variant="ghost" size="lg">
                <span style={{ color: '#fff' }}>For companies</span>
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

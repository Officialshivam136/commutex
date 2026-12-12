import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDemo } from '../api/ApiContext';
import { useSession } from '../auth/SessionContext';
import { Icon, type IconName } from './Icon';
import { CommuteScene } from './Illustrations';
import { NotificationBell, useUnreadCount } from './NotificationBell';
import { Avatar, Brand, ButtonLink, Skeleton } from './ui';

// ---------- Theme ----------

type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'commutex.theme';

function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

export function applyStoredTheme() {
  const t = readTheme();
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const systemDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const dark = theme === 'dark' || (theme === 'system' && systemDark);

  useEffect(() => {
    try {
      if (theme === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage unavailable: the choice lasts for this page only */
    }
    applyStoredTheme();
  }, [theme]);

  return (
    <button
      type="button"
      className="icon-btn"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={dark ? 'Light theme' : 'Dark theme'}
    >
      <Icon name={dark ? 'sun' : 'moon'} size={18} />
    </button>
  );
}

// ---------- Demo notice ----------

export function DemoBar() {
  const demo = useDemo();
  const navigate = useNavigate();
  const { refresh } = useSession();
  if (demo?.kind === 'sharedDemo')
    return (
      <div className="demo-bar">
        <strong>Shared demo:</strong> everyone sees and can change this sample data. Do not enter real personal details.
      </div>
    );
  if (!demo || demo.kind !== 'browser' || !demo.reset) return null;
  const reset = demo.reset.bind(demo);
  return (
    <div className="demo-bar">
      <strong>Demo:</strong> everything is stored in this browser and the coworkers are simulated.{' '}
      <button
        type="button"
        className="btn-ghost"
        style={{
          border: 0,
          background: 'none',
          cursor: 'pointer',
          fontWeight: 600,
          textDecoration: 'underline',
          padding: 0,
        }}
        onClick={async () => {
          if (
            !window.confirm('Reset the demo? Accounts, vehicles and rides you created in this browser will be removed.')
          )
            return;
          reset();
          await refresh();
          navigate('/');
        }}
      >
        Reset demo
      </button>
    </div>
  );
}

// ---------- Public site ----------

const siteLinks = [
  { to: '/how-it-works', label: 'How it works' },
  { to: '/install', label: 'Install app' },
  { to: '/safety', label: 'Safety' },
  { to: '/for-companies', label: 'For companies' },
  { to: '/privacy', label: 'Privacy' },
  { to: '/terms', label: 'Terms' },
  { to: '/delete-account', label: 'Delete account' },
];

export function SiteLayout() {
  const [open, setOpen] = useState(false);
  const { user } = useSession();
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <>
      <DemoBar />
      <header className="site-header">
        <div className="container site-header-inner">
          <Brand />
          <nav className={`site-nav ${open ? 'open' : ''}`} aria-label="Main">
            {siteLinks.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? 'active' : '')}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="site-actions">
            <ThemeToggle />
            {user ? (
              <ButtonLink to="/app" size="sm">
                Open app
              </ButtonLink>
            ) : (
              <>
                <ButtonLink to="/login" variant="secondary" size="sm">
                  Sign in
                </ButtonLink>
                <ButtonLink to="/register" size="sm">
                  Get started
                </ButtonLink>
              </>
            )}
            <button
              type="button"
              className="icon-btn nav-toggle"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              <Icon name={open ? 'x' : 'menu'} size={18} />
            </button>
          </div>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="stack-sm" style={{ maxWidth: 360 }}>
            <Brand />
            <p className="muted small">Your daily commute, shared with trusted coworkers. Made for offices in India.</p>
          </div>
          <div className="stack-sm">
            <nav className="footer-links" aria-label="Footer">
              {siteLinks.map((l) => (
                <Link key={l.to} to={l.to}>
                  {l.label}
                </Link>
              ))}
              <Link to="/login">Sign in</Link>
            </nav>
            <p className="muted tiny">
              CommuteX does not handle payments and takes no commission. Rides are arranged between coworkers.
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}

// ---------- Sign-in pages ----------

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <DemoBar />
      <div className="auth-page">
        <aside className="auth-aside">
          <Brand />
          <div className="stack">
            <h2 style={{ color: '#fff', fontSize: 32 }}>Your daily commute, shared with trusted coworkers.</h2>
            <p style={{ opacity: 0.85, maxWidth: 420 }}>
              Only people your company has accepted can join. You choose a neighbourhood, never share your address, and
              split costs directly with your coworkers.
            </p>
          </div>
          <CommuteScene className="auth-scene" />
          <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0, opacity: 0.9 }}>
            {['Verified work email', 'Areas, not addresses', 'No payments, no commission'].map((t) => (
              <li key={t} className="row">
                <Icon name="checkCircle" size={18} /> {t}
              </li>
            ))}
          </ul>
        </aside>
        <main className="auth-main">
          <div className="auth-card">
            <div className="row between">
              <Link to="/" className="back-link">
                <Icon name="chevronLeft" size={16} /> Home
              </Link>
              <ThemeToggle />
            </div>
            <CommuteScene className="auth-scene-mobile" />
            {children}
          </div>
        </main>
      </div>
    </>
  );
}

// ---------- Signed-in app ----------

const appLinks: { to: string; label: string; short: string; icon: IconName; end?: boolean; mobile?: boolean }[] = [
  { to: '/app', label: 'Home', short: 'Home', icon: 'home', end: true, mobile: true },
  { to: '/app/find', label: 'Find a ride', short: 'Find', icon: 'search', mobile: true },
  { to: '/app/offer', label: 'Offer a ride', short: 'Offer', icon: 'plus', mobile: true },
  { to: '/app/rides', label: 'My rides', short: 'My rides', icon: 'calendar', mobile: true },
  { to: '/app/commute', label: 'My commute', short: 'Commute', icon: 'route' },
  { to: '/app/vehicles', label: 'My vehicles', short: 'Vehicles', icon: 'car' },
  { to: '/app/account', label: 'Account', short: 'Account', icon: 'user', mobile: true },
];

function UnreadBadge({ n }: { n: number }) {
  return n ? (
    <span key={n} className="bell-count" style={{ position: 'static', marginLeft: 'auto' }}>
      <span className="visually-hidden">, unread: </span>
      {n > 9 ? '9+' : n}
    </span>
  ) : null;
}

export function AppLayout() {
  const { user, signOut } = useSession();
  const unread = useUnreadCount();
  const navigate = useNavigate();
  if (!user) return null;
  const name = user.profile.fullName ?? user.email;
  const isAdmin = user.role === 'COMPANY_ADMIN' || user.role === 'PLATFORM_ADMIN';

  const logout = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <>
      <DemoBar />
      <div className="app-shell">
        <aside className="sidebar">
          <Brand to="/app" />
          <nav aria-label="App">
            {appLinks.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}
              >
                <Icon name={l.icon} size={19} /> {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-foot">
            <NavLink to="/app/notifications" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
              <Icon name="bell" size={19} /> Notifications <UnreadBadge n={unread} />
            </NavLink>
            <NavLink to="/app/safety" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
              <Icon name="shield" size={19} /> Safety
            </NavLink>
            {isAdmin ? (
              <NavLink to="/admin" className="side-link">
                <Icon name="settings" size={19} /> Company admin
              </NavLink>
            ) : null}
            <NavLink to="/app/sos" className="side-link" style={{ color: 'var(--danger)' }}>
              <Icon name="phone" size={19} /> Emergency
            </NavLink>
            <button
              type="button"
              className="side-link"
              style={{ border: 0, background: 'none', cursor: 'pointer', width: '100%' }}
              onClick={logout}
            >
              <Icon name="logout" size={19} /> Sign out
            </button>
            <div className="row" style={{ padding: '8px 4px' }}>
              <Avatar name={name} photoUrl={user.profile.photoUrl} size={36} approved={user.companyApproved} />
              <div className="grow">
                <div
                  className="small"
                  style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {name}
                </div>
                <div className="tiny muted">{user.company.name}</div>
              </div>
              <ThemeToggle />
            </div>
          </div>
        </aside>
        <div className="app-main">
          <header className="app-topbar">
            <Brand to="/app" />
            <div className="row">
              <Link to="/app/sos" className="icon-btn" aria-label="Emergency" style={{ color: 'var(--danger)' }}>
                <Icon name="phone" size={19} />
              </Link>
              <NotificationBell count={unread} />
              <ThemeToggle />
              <Link to="/app/account" aria-label="Account">
                <Avatar name={name} photoUrl={user.profile.photoUrl} size={34} />
              </Link>
            </div>
          </header>
          <Outlet />
        </div>
        <nav className="bottom-nav" aria-label="App">
          {appLinks
            .filter((l) => l.mobile)
            .map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : '')}>
                <Icon name={l.icon} size={22} />
                {l.short}
              </NavLink>
            ))}
        </nav>
      </div>
    </>
  );
}

// ---------- Guards ----------

function FullPageLoading() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }} aria-busy="true" aria-label="Loading">
      <div className="stack" style={{ width: 240, alignItems: 'center' }}>
        <Skeleton height={48} width={48} style={{ borderRadius: 16 }} />
        <Skeleton height={14} width={160} />
      </div>
    </div>
  );
}

/** Signed-in pages: unverified people finish verifying, people without a profile finish it first. */
export function RequireUser({ allowIncompleteProfile = false }: { allowIncompleteProfile?: boolean }) {
  const { state } = useSession();
  const location = useLocation();
  if (state.status === 'loading') return <FullPageLoading />;
  if (state.status === 'signedOut') {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  const { user } = state;
  if (user.status === 'PENDING_EMAIL')
    return <Navigate to={`/verify-email?email=${encodeURIComponent(user.email)}`} replace />;
  if (user.status === 'PENDING_APPROVAL') return <Navigate to="/waiting" replace />;
  if (user.status === 'DELETION_PENDING') return <Navigate to="/deletion-pending" replace />;
  if (user.status === 'SUSPENDED') return <Navigate to="/login?suspended=1" replace />;
  if (!user.profile.completed && !allowIncompleteProfile) return <Navigate to="/app/setup" replace />;
  return <Outlet />;
}

/** Where to go after signing in: the app page the person was sent away from, never anywhere outside the app. */
export function safeNext(next: string | null): string {
  return next && /^\/(app|admin)(\/|$|\?)/.test(next) ? next : '/app';
}

/** Sign-in and sign-up pages send people who are already signed in to the app (back to where they were going). */
export function RedirectIfSignedIn() {
  const { state } = useSession();
  const [params] = useSearchParams();
  if (state.status === 'loading') return <FullPageLoading />;
  if (state.status === 'signedIn' && state.user.status === 'ACTIVE') {
    return <Navigate to={state.user.profile.completed ? safeNext(params.get('next')) : '/app/setup'} replace />;
  }
  return <Outlet />;
}

export function PageHead({
  title,
  subtitle,
  back,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: { to: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <div className="stack-sm">
      {back ? (
        <Link to={back.to} className="back-link">
          <Icon name="chevronLeft" size={16} /> {back.label}
        </Link>
      ) : null}
      <div className="page-head">
        <div className="stack-sm">
          <h1>{title}</h1>
          {subtitle ? <p className="muted">{subtitle}</p> : null}
        </div>
        {actions}
      </div>
    </div>
  );
}

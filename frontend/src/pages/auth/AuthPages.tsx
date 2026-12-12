import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useApi, useDemo } from '../../api/ApiContext';
import { ApiError } from '../../api/types';
import { DEMO_DOMAIN, DEMO_PASSWORD } from '../../api/demo/seed';
import { useSession } from '../../auth/SessionContext';
import { Icon } from '../../components/Icon';
import { useCelebration } from '../../components/Celebrate';
import { AuthLayout, safeNext } from '../../components/layouts';
import { Avatar, Banner, Button, PasswordField, TextField } from '../../components/ui';
import { emailError, passwordChecks, passwordOk } from '../../lib/rules';
import { errorMessage, fieldErrors } from '../../lib/useAsync';

function PasswordRules({ password, email }: { password: string; email: string }) {
  return (
    <ul className="rule-list" style={{ listStyle: 'none', padding: 0, margin: 0 }} aria-label="Password rules">
      {passwordChecks(password, email).map((c) => (
        <li key={c.label} className={c.met ? 'met row' : 'row'} style={{ gap: 6 }}>
          <Icon name={c.met ? 'checkCircle' : 'info'} size={15} />
          <span>
            {c.label}
            <span className="visually-hidden">{c.met ? ' (met)' : ' (not met)'}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------- Sign in ----------

const SAMPLE_ACCOUNTS = [
  { email: `priya@${DEMO_DOMAIN}`, name: 'Priya Sharma', note: 'Drives and rides. Has a seat request waiting.' },
  { email: `meera@${DEMO_DOMAIN}`, name: 'Meera Pillai', note: 'Rides only.' },
];
/** Only the server has admin tools, so this one is offered on the shared demo alone. */
const ADMIN_ACCOUNT = { email: `admin@${DEMO_DOMAIN}`, name: 'Asha Menon', note: 'Company admin.' };

export function Login() {
  const api = useApi();
  const demo = useDemo();
  const { setUser } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const next = params.get('next');
  const sampleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (params.get('demo') && sampleRef.current) sampleRef.current.scrollIntoView({ block: 'center' });
  }, [params]);

  const [overlay, celebrate] = useCelebration();
  const go = async (user: Awaited<ReturnType<typeof api.login>>) => {
    const first = user.profile.fullName?.split(' ')[0];
    await celebrate(first ? `Welcome back, ${first}!` : 'Welcome back!', 'Taking you to your commute…');
    setUser(user);
    navigate(user.profile.completed ? safeNext(next) : '/app/setup', { replace: true });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (emailError(email) || !password) return;
    setBusy('form');
    try {
      await go(await api.login(email, password));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        navigate(`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`);
        return;
      }
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const sample = async (sampleEmail: string) => {
    setBusy(sampleEmail);
    setError(null);
    try {
      await go(await api.login(sampleEmail, DEMO_PASSWORD));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AuthLayout>
      {overlay}
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Welcome back</h1>
        <p className="muted">Sign in with your work email.</p>
      </div>
      {params.get('suspended') && !error ? (
        <Banner tone="warning">Your account has been suspended by your company. Contact your company admin.</Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <form className="stack" onSubmit={submit} noValidate>
        <TextField
          label="Work email"
          name="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={submitted ? emailError(email) : null}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={submitted && !password ? 'Enter your password.' : null}
        />
        <div className="row between">
          <span />
          <Link to="/forgot-password" className="small">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" block size="lg" loading={busy === 'form'}>
          Sign in
        </Button>
      </form>
      <p className="center muted">
        New to CommuteX? <Link to="/register">Create an account</Link>
      </p>
      {demo ? (
        <div className="card stack-sm" ref={sampleRef}>
          <strong>Try a sample account</strong>
          <p className="muted small">Explore with a coworker from the demo company, Acme Technologies.</p>
          {(demo.kind === 'sharedDemo' ? [...SAMPLE_ACCOUNTS, ADMIN_ACCOUNT] : SAMPLE_ACCOUNTS).map((s) => (
            <button
              key={s.email}
              type="button"
              className="choice"
              onClick={() => sample(s.email)}
              disabled={busy !== null}
              aria-label={`Sign in as ${s.name}`}
            >
              <Avatar name={s.name} size={36} />
              <span className="grow">
                <strong>{s.name}</strong>
                <span className="muted small" style={{ display: 'block' }}>
                  {s.note}
                </span>
              </span>
              {busy === s.email ? <span className="spinner" /> : <Icon name="chevronRight" size={18} />}
            </button>
          ))}
        </div>
      ) : null}
    </AuthLayout>
  );
}

// ---------- Register ----------

export function Register() {
  const api = useApi();
  const demo = useDemo();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [overlay, celebrate] = useCelebration();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    setFields({});
    if (emailError(email) || !passwordOk(password, email)) return;
    setBusy(true);
    try {
      await api.register(email, password);
      await celebrate('Check your inbox', `We sent a 6-digit code to ${email.trim().toLowerCase()}.`);
      navigate(`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`);
    } catch (err) {
      const f = fieldErrors(err);
      setFields(f);
      if (!Object.keys(f).length || (err instanceof ApiError && err.code === 'COMPANY_NOT_SUPPORTED'))
        setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      {overlay}
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Create your account</h1>
        <p className="muted">Use your company email. We will send a 6-digit code to confirm it.</p>
      </div>
      {demo ? (
        <Banner tone="info">
          In this demo, sign up with any address ending in <strong>@{DEMO_DOMAIN}</strong>, for example you@
          {DEMO_DOMAIN}.
        </Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <form className="stack" onSubmit={submit} noValidate>
        <TextField
          label="Work email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="name@yourcompany.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={(submitted ? emailError(email) : null) ?? fields.email}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={
            submitted && !passwordOk(password, email)
              ? 'Choose a password that meets all the rules below.'
              : fields.password
          }
        />
        <PasswordRules password={password} email={email} />
        <Button type="submit" block size="lg" loading={busy}>
          Create account
        </Button>
        <p className="muted small">
          By continuing you agree to the <Link to="/terms">terms of use</Link> and to how we use your data, described in
          the <Link to="/privacy">privacy notice</Link>.
        </p>
      </form>
      <p className="center muted">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
}

// ---------- Verify email ----------

/**
 * The 6-digit code as one field: typing, pasting and phone autofill (which delivers all six digits at once) all work,
 * and screen readers hear a single labelled field.
 */
function CodeInput({ value, onChange, disabled }: { value: string; onChange(v: string): void; disabled?: boolean }) {
  return (
    <input
      className="code-input"
      aria-label="Verification code, 6 digits"
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      maxLength={12}
      placeholder="••••••"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
    />
  );
}

function DemoInbox({ email, refreshKey }: { email: string; refreshKey: number }) {
  const demo = useDemo();
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void demo?.lastCode(email).then((c) => live && setCode(c));
    return () => {
      live = false;
    };
  }, [demo, email, refreshKey]);
  if (!demo) return null;
  return (
    <div className="card stack-sm" style={{ background: 'var(--surface-2)' }}>
      <div className="row">
        <Icon name="inbox" size={18} />
        <strong className="small">{demo.kind === 'browser' ? 'Demo inbox' : 'Development inbox'}</strong>
      </div>
      <p className="small muted">
        {demo.kind === 'browser'
          ? 'There is no real email in the demo.'
          : 'The development server does not send real email.'}{' '}
        The code that would be sent to {email} is:
      </p>
      <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '0.2em' }}>{code ?? '------'}</div>
    </div>
  );
}

export function VerifyEmail() {
  const api = useApi();
  const { setUser } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const email = params.get('email') ?? '';
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(60);
  const [inboxKey, setInboxKey] = useState(0);
  const [overlay, celebrate] = useCelebration();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const verify = async (value: string) => {
    if (value.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const user = await api.verifyEmail(email, value);
      await celebrate("You're in!", 'Your work email is verified.');
      setUser(user);
      navigate(user.profile.completed ? '/app' : '/app/setup', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    setInfo(null);
    try {
      await api.resendCode(email);
      setInfo('We sent a new code. Codes expire after 15 minutes.');
      setCooldown(60);
      setInboxKey((k) => k + 1);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (!email) {
    return (
      <AuthLayout>
        <Banner tone="warning">We don&apos;t know which email to verify.</Banner>
        <Link to="/register">Go back to sign up</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      {overlay}
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Check your email</h1>
        <p className="muted">
          We sent a 6-digit code to <strong>{email}</strong>. It expires in 15 minutes.
        </p>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {info ? <Banner tone="success">{info}</Banner> : null}
      <CodeInput
        value={code}
        disabled={busy}
        onChange={(v) => {
          setCode(v);
          if (v.length === 6) void verify(v);
        }}
      />
      <Button block size="lg" loading={busy} disabled={code.length !== 6} onClick={() => verify(code)}>
        Verify
      </Button>
      <div className="stack-sm center">
        <Button variant="ghost" onClick={resend} disabled={cooldown > 0}>
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </Button>
        <Link to="/register" className="small">
          Use a different email
        </Link>
      </div>
      <DemoInbox email={email} refreshKey={inboxKey} />
    </AuthLayout>
  );
}

// ---------- Forgot and reset password ----------

export function ForgotPassword() {
  const api = useApi();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (emailError(email)) return;
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(email);
      navigate(`/reset-password?email=${encodeURIComponent(email.trim().toLowerCase())}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Reset your password</h1>
        <p className="muted">
          Enter your work email. If it belongs to an account, we will send a code to reset your password.
        </p>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <form className="stack" onSubmit={submit} noValidate>
        <TextField
          label="Work email"
          name="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={submitted ? emailError(email) : null}
        />
        <Button type="submit" block size="lg" loading={busy}>
          Send code
        </Button>
      </form>
      <p className="center muted">
        Remembered it? <Link to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
}

export function ResetPassword() {
  const api = useApi();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const email = params.get('email') ?? '';
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (code.length !== 6 || !passwordOk(password, email)) return;
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(email, code, password);
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthLayout>
        <Banner tone="success" title="Password changed">
          Sign in with your new password. Anyone signed in with the old one has been signed out.
        </Banner>
        <Button block size="lg" onClick={() => navigate('/login')}>
          Sign in
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Choose a new password</h1>
        <p className="muted">
          If <strong>{email}</strong> has an account, we sent it a 6-digit code.
        </p>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <form className="stack" onSubmit={submit} noValidate>
        <div className="field">
          <span className="field-label">Code from the email</span>
          <CodeInput value={code} onChange={setCode} disabled={busy} />
          {submitted && code.length !== 6 ? <span className="field-error">Enter the 6-digit code.</span> : null}
        </div>
        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={submitted && !passwordOk(password, email) ? 'Choose a password that meets all the rules below.' : null}
        />
        <PasswordRules password={password} email={email} />
        <Button type="submit" block size="lg" loading={busy}>
          Set new password
        </Button>
      </form>
      <DemoInbox email={email} refreshKey={0} />
    </AuthLayout>
  );
}

export function Waiting() {
  const { user, signOut, refresh } = useSession();
  const navigate = useNavigate();
  return (
    <AuthLayout>
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Waiting for approval</h1>
        <p className="muted">
          {user?.company.name ?? 'Your company'} approves each new member. We will let you in as soon as they do.
        </p>
      </div>
      <Button block onClick={() => refresh()}>
        Check again
      </Button>
      <Button
        block
        variant="secondary"
        onClick={async () => {
          await signOut();
          navigate('/');
        }}
      >
        Sign out
      </Button>
    </AuthLayout>
  );
}

// ---------- Deletion pending ----------

export function DeletionPending() {
  const api = useApi();
  const { user, setUser, signOut } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return <Navigate to="/login" replace />;
  if (user.status !== 'DELETION_PENDING') return <Navigate to="/app" replace />;
  const when = user.deletionScheduledFor ? new Date(user.deletionScheduledFor) : null;
  return (
    <AuthLayout>
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Your account is scheduled for deletion</h1>
        <p className="muted">
          {when
            ? `Everything we hold about you will be deleted on ${when.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' })}.`
            : 'Everything we hold about you will be deleted soon.'}{' '}
          If you changed your mind, keep your account now. Rides and seats cancelled when you asked are not restored.
        </p>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        block
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            setUser(await api.keepAccount());
            navigate('/app', { replace: true });
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Keep my account
      </Button>
      <Button
        block
        variant="secondary"
        onClick={async () => {
          await signOut();
          navigate('/');
        }}
      >
        Sign out
      </Button>
    </AuthLayout>
  );
}

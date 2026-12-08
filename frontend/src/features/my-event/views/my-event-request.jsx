import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { apiMessage, myEventApi, rememberToken } from '../my-event-api';

const MODES = {
  password: { title: 'Sign in to your GDG Kolachi profile', button: 'Sign in', busy: 'Signing in…' },
  forgot: { title: 'Reset your password', button: 'Email me a reset link', busy: 'Sending…' },
};

/**
 * Sign in to the attendee profile (My Event) with email and password. There is
 * no sign-up and no emailed sign-in link here: an account comes from the first
 * event registration (with CNIC), and the attendee sets their password from the
 * approval email. This page is for signing in again once a session expires.
 * The reset request answers the same for every address, so this page cannot
 * reveal who is registered.
 */
/** Where to go after signing in: only a station (form or booth) on this site. */
const safeNext = (next) => (next && /^\/station\/[^/?#]+$/.test(next) ? next : null);

export default function MyEventRequest({ expired = false }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [mode, setMode] = useState('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const login = useMutation({ mutationFn: myEventApi.login });
  const forgot = useMutation({ mutationFn: myEventApi.forgotPassword });
  const pending = login.isPending || forgot.isPending;

  const switchTo = (next) => {
    setMode(next);
    setMessage('');
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    const address = email.trim();
    try {
      if (mode === 'password') {
        const { token } = await login.mutateAsync({ email: address, password });
        rememberToken(token);
        navigate(next ?? `/me/${token}`, { replace: true });
      } else {
        setMessage((await forgot.mutateAsync(address)).message);
      }
    } catch (err) {
      setError(err.response?.status === 400 && mode !== 'password' ? 'Please check the email address.' : apiMessage(err));
    }
  };

  const m = MODES[mode];
  return (
    <div className="mx-auto w-full max-w-md px-1 py-6 sm:py-12">
      <header className="mb-5 px-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {expired ? 'Your session has expired' : m.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {mode === 'password' && (expired
            ? 'Sign in again with your email and password.'
            : next
              ? 'Sign in to continue. You will go straight back to where you scanned.'
              : 'Your entry pass, the agenda, live updates and everything you have done at GDG Kolachi events.')}
          {mode === 'forgot' && 'Enter the email you registered with and we will send you a link to choose a new password.'}
        </p>
      </header>

      <form onSubmit={submit} className="ui-card space-y-4 p-5">
        <div>
          <label htmlFor="me-email" className="mb-1 block text-xs font-semibold text-slate-600">Email</label>
          <input id="me-email" type="email" className="ui-input" autoComplete="email" required
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        {mode === 'password' && (
          <div>
            <div className="mb-1 flex items-baseline justify-between">
              <label htmlFor="me-password" className="block text-xs font-semibold text-slate-600">Password</label>
              <button type="button" className="text-xs font-semibold text-gdg-blue hover:underline" onClick={() => switchTo('forgot')}>
                Forgot password?
              </button>
            </div>
            <input id="me-password" type="password" className="ui-input" autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        )}
        <button type="submit" className="ui-btn-primary w-full py-3"
          disabled={pending || !email.trim() || (mode === 'password' && !password)}>
          {pending ? m.busy : m.button}
        </button>
        {message && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200" role="status">{message}</p>}
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200" role="alert">{error}</p>}
      </form>

      <p className="mt-4 px-1 text-center text-sm text-slate-600">
        {mode === 'password' ? (
          <>New here? Your profile is created when you{' '}
            <Link to="/" className="font-semibold text-gdg-blue no-underline hover:underline">register for an event</Link>.
            Once your registration is approved, we email you to set your password.
          </>
        ) : (
          <button type="button" className="font-semibold text-gdg-blue hover:underline" onClick={() => switchTo('password')}>
            Back to sign in
          </button>
        )}
      </p>
    </div>
  );
}

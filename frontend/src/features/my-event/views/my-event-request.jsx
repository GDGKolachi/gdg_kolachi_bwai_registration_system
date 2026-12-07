import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { apiMessage, myEventApi, rememberToken } from '../my-event-api';

const MODES = {
  password: { title: 'Sign in to your GDG Kolachi profile', button: 'Sign in', busy: 'Signing in…' },
  link: { title: 'Email me a sign-in link', button: 'Email me my link', busy: 'Sending…' },
  forgot: { title: 'Reset your password', button: 'Email me a reset link', busy: 'Sending…' },
};

/**
 * Sign in to the attendee profile (My Event): with email and password, or with
 * a personal link sent by email (first time, or no password yet). The link and
 * reset requests answer the same for every address, so this page cannot reveal
 * who is registered.
 */
export default function MyEventRequest({ expired = false }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const login = useMutation({ mutationFn: myEventApi.login });
  const requestLink = useMutation({ mutationFn: myEventApi.requestLink });
  const forgot = useMutation({ mutationFn: myEventApi.forgotPassword });
  const pending = login.isPending || requestLink.isPending || forgot.isPending;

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
        navigate(`/me/${token}`, { replace: true });
      } else if (mode === 'link') {
        setMessage((await requestLink.mutateAsync(address)).message);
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
          {expired ? 'This link has expired' : m.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {mode === 'password' && 'Your entry pass, the agenda, live updates and everything you have done at GDG Kolachi events.'}
          {mode === 'link' && 'First time here, or no password yet? Enter the email you registered with and we will send you your personal sign-in link.'}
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
          <>No password yet?{' '}
            <button type="button" className="font-semibold text-gdg-blue hover:underline" onClick={() => switchTo('link')}>Email me a sign-in link</button>
          </>
        ) : (
          <button type="button" className="font-semibold text-gdg-blue hover:underline" onClick={() => switchTo('password')}>
            Sign in with a password instead
          </button>
        )}
      </p>
    </div>
  );
}

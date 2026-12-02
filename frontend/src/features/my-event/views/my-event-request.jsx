import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { myEventApi } from '../my-event-api';

/**
 * Ask for the personal My Event link by email. The backend answers the same
 * way for every address, so this page cannot reveal who is registered.
 */
export default function MyEventRequest({ expired = false }) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const request = useMutation({ mutationFn: myEventApi.requestLink });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await request.mutateAsync(email.trim());
      setMessage(res.message);
    } catch (err) {
      const status = err.response?.status;
      if (status === 429) setError('Too many attempts. Try again in a minute.');
      else if (status === 400) setError('Please check the email address.');
      else setError('Something went wrong. Please try again.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-1 py-6 sm:py-12">
      <header className="mb-5 px-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {expired ? 'This link has expired' : 'My Event'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Your entry passes and everything you have done at GDG Kolachi events. Enter the email you registered with
          and we will send you your personal link.
        </p>
      </header>

      <form onSubmit={submit} className="ui-card space-y-4 p-5">
        <div>
          <label htmlFor="me-email" className="mb-1 block text-xs font-semibold text-slate-600">Email</label>
          <input id="me-email" type="email" className="ui-input" autoComplete="email" required
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <button type="submit" className="ui-btn-primary w-full py-3" disabled={request.isPending || !email.trim()}>
          {request.isPending ? 'Sending…' : 'Email me my link'}
        </button>
        {message && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200" role="status">{message}</p>}
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200" role="alert">{error}</p>}
      </form>
    </div>
  );
}

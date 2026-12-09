import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { apiMessage, myEventApi, rememberToken, passwordIssue } from '../my-event-api';
import PasswordFields from '../components/password-fields';

/** Opened from the reset email: choose a new password, then straight into the profile. */
export default function PasswordReset() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const reset = useMutation({ mutationFn: myEventApi.resetPassword });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await reset.mutateAsync({ token, password });
      rememberToken(res.token);
      navigate(`/me/${res.token}`, { replace: true });
    } catch (err) {
      setError(apiMessage(err));
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-1 py-6 sm:py-12">
      <header className="mb-5 px-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Choose a new password</h1>
        <p className="mt-1 text-sm text-slate-600">For your GDG Kolachi profile. You will be signed in right after.</p>
      </header>
      <form onSubmit={submit} className="ui-card space-y-4 p-5">
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} idPrefix="reset" />
        <button type="submit" className="ui-btn-primary w-full py-3" disabled={reset.isPending || !!passwordIssue(password, confirm)}>
          {reset.isPending ? 'Saving…' : 'Save and sign in'}
        </button>
        {error && (
          <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200" role="alert">
            {error} <Link to="/me" className="font-semibold underline">Back to sign in</Link>
          </p>
        )}
      </form>
    </div>
  );
}

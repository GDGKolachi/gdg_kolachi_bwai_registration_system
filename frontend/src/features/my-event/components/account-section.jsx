import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { apiMessage, forgetToken, myEventApi, passwordIssue } from '../my-event-api';
import PasswordFields from './password-fields';

/** Password and sign-out, at the bottom of the Me tab. */
export default function AccountSection({ token, hasPassword, onChanged }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await myEventApi.setPassword(token, { password, currentPassword: hasPassword ? current : undefined });
      toast.success(hasPassword ? 'Password changed' : 'Password set. You can now sign in with your email.');
      setOpen(false);
      setCurrent('');
      setPassword('');
      setConfirm('');
      onChanged();
    } catch (err) {
      setError(apiMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const signOut = () => {
    forgetToken();
    navigate('/', { replace: true });
  };

  return (
    <section className="ui-card mt-6 p-4">
      <h2 className="text-sm font-semibold text-slate-800">Account</h2>
      <p className="mt-0.5 text-xs text-slate-500">
        {hasPassword ? 'You can sign in with your email and password.' : 'No password yet: set one to sign in with your email any time.'}
      </p>
      {open ? (
        <form onSubmit={save} className="mt-3 space-y-3">
          {hasPassword && (
            <div>
              <label htmlFor="acct-current" className="mb-1 block text-xs font-semibold text-slate-600">Current password</label>
              <input id="acct-current" type="password" className="ui-input" autoComplete="current-password" required
                value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
          )}
          <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} idPrefix="acct" />
          {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200" role="alert">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className="ui-btn-primary flex-1" disabled={saving || (hasPassword && !current) || !!passwordIssue(password, confirm)}>
              {saving ? 'Saving…' : hasPassword ? 'Change password' : 'Set password'}
            </button>
            <button type="button" className="ui-btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {hasPassword && (
            <p className="text-xs text-slate-500">Forgot it? Sign out, then use “Forgot password?” on the sign-in page.</p>
          )}
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="ui-btn-secondary !py-1.5 text-sm" onClick={() => setOpen(true)}>
            {hasPassword ? 'Change password' : 'Set a password'}
          </button>
          <button type="button" className="ui-btn-secondary !py-1.5 text-sm" onClick={signOut}>Sign out of this device</button>
        </div>
      )}
    </section>
  );
}

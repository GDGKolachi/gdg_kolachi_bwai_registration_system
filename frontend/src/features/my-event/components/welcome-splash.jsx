import { useState } from 'react';
import { apiMessage, myEventApi, passwordIssue } from '../my-event-api';
import PasswordFields from './password-fields';

/**
 * First sign-in walkthrough: welcome, the pass QR is the one QR for the whole
 * event, then (if they have none) a password for next time. Shown once per
 * attendee; the server records that it was seen.
 */
export default function WelcomeSplash({ token, name, pass, hasPassword, onDone }) {
  const steps = ['welcome', 'pass', ...(hasPassword ? [] : ['password'])];
  const [step, setStep] = useState(0);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = (name || '').split(/\s+/)[0];
  const current = steps[step];
  const last = step === steps.length - 1;

  const finish = async () => {
    try { await myEventApi.markOnboarded(token); } catch { /* shown again next time; harmless */ }
    onDone();
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await myEventApi.setPassword(token, { password });
      await finish();
    } catch (err) {
      setError(apiMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="max-h-[92dvh] w-full max-w-md animate-[sheet-up_200ms_ease-out] overflow-y-auto rounded-t-3xl bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <div className="mb-5 flex justify-center gap-1.5" aria-hidden>
          {steps.map((s, i) => (
            <span key={s} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-gdg-blue' : 'w-1.5 bg-slate-200'}`} />
          ))}
        </div>

        {current === 'welcome' && (
          <div className="text-center">
            <div className="text-5xl" aria-hidden>👋</div>
            <h2 id="welcome-title" className="mt-3 text-2xl font-bold tracking-tight text-slate-900">Welcome{first ? `, ${first}` : ''}!</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              This is your <strong>GDG Kolachi profile</strong>: your entry pass, the day&apos;s agenda, live updates from the
              organizers, and everything you have done at our events.
            </p>
          </div>
        )}

        {current === 'pass' && (
          <div className="text-center">
            <h2 id="welcome-title" className="text-xl font-bold tracking-tight text-slate-900">Your pass QR is your key</h2>
            {pass?.kind === 'qr' ? (
              <img src={pass.qr} alt="Your pass QR" className="mx-auto mt-4 h-44 w-44 rounded-xl ring-1 ring-slate-200" />
            ) : (
              <div className="mx-auto mt-4 flex h-28 w-28 items-center justify-center rounded-2xl bg-slate-50 text-5xl ring-1 ring-slate-200" aria-hidden>🎟</div>
            )}
            <ul className="mt-4 space-y-2 text-left text-sm text-slate-700">
              <li className="flex gap-2"><span aria-hidden>✅</span><span>Show it at the <strong>entrance</strong> to check in. That first scan unlocks everything else.</span></li>
              <li className="flex gap-2"><span aria-hidden>🍽</span><span>Show the <strong>same QR</strong> all day: booths, meals, swag and sessions.</span></li>
              <li className="flex gap-2"><span aria-hidden>📱</span><span>Find it any time under the <strong>Pass</strong> tab. A screenshot works too.</span></li>
            </ul>
            {!pass && <p className="mt-3 text-xs text-slate-500">Your pass appears here once your seat is confirmed.</p>}
          </div>
        )}

        {current === 'password' && (
          <form onSubmit={savePassword} className="space-y-4">
            <div className="text-center">
              <h2 id="welcome-title" className="text-xl font-bold tracking-tight text-slate-900">Secure your profile</h2>
              <p className="mt-1 text-sm text-slate-600">Set a password so you can sign in with your email any time, without waiting for a link.</p>
            </div>
            <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} idPrefix="welcome" />
            {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200" role="alert">{error}</p>}
            <button type="submit" className="ui-btn-primary w-full py-3" disabled={saving || !!passwordIssue(password, confirm)}>
              {saving ? 'Saving…' : 'Set password'}
            </button>
            <button type="button" className="w-full py-2 text-sm font-semibold text-slate-500 hover:text-slate-800" onClick={finish}>
              Skip for now
            </button>
          </form>
        )}

        {current !== 'password' && (
          <button type="button" className="ui-btn-primary mt-6 w-full py-3" onClick={() => (last ? finish() : setStep(step + 1))}>
            {last ? 'Go to my profile' : 'Next'}
          </button>
        )}
      </div>
    </div>
  );
}

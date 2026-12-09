import { MIN_PASSWORD_LENGTH, passwordIssue } from '../my-event-api';

/** New password + confirmation fields. */
export default function PasswordFields({ password, confirm, onPassword, onConfirm, idPrefix = 'pw' }) {
  const issue = password || confirm ? passwordIssue(password, confirm) : null;
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-new`} className="mb-1 block text-xs font-semibold text-slate-600">New password</label>
        <input id={`${idPrefix}-new`} type="password" className="ui-input" autoComplete="new-password" required
          minLength={MIN_PASSWORD_LENGTH} value={password} onChange={(e) => onPassword(e.target.value)} />
        <p className="mt-1 text-xs text-slate-500">At least {MIN_PASSWORD_LENGTH} characters.</p>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-confirm`} className="mb-1 block text-xs font-semibold text-slate-600">Repeat it</label>
        <input id={`${idPrefix}-confirm`} type="password" className="ui-input" autoComplete="new-password" required
          value={confirm} onChange={(e) => onConfirm(e.target.value)} />
        {issue && confirm && <p className="mt-1 text-xs font-medium text-rose-700">{issue}</p>}
      </div>
    </>
  );
}

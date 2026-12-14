import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { adminRegistrationApi } from '../admin-registration-api';

// Links are long and sent more than once (test, then the real send), so they
// are remembered per event.
const PREF_KEY = 'gdg.admin.registrations.post-event-email.v1';
const inputCls = 'ui-input';

function readPref(eventId) {
  try {
    return JSON.parse(localStorage.getItem(`${PREF_KEY}.${eventId}`)) || {};
  } catch {
    return {};
  }
}

const isHttps = (value) => /^https:\/\/\S+\.\S+/i.test(value.trim());

/**
 * After-event email for one event: a feedback form button, an optional
 * community link and an optional note. Sends to everyone who checked in or to
 * the selected registrations, skipping people who already received it.
 */
export default function PostEventEmailModal({ eventId, eventTitle, selectedIds, onClose }) {
  const saved = readPref(eventId);
  const [feedbackUrl, setFeedbackUrl] = useState(saved.feedbackUrl || '');
  const [communityUrl, setCommunityUrl] = useState(saved.communityUrl || '');
  const [communityLabel, setCommunityLabel] = useState(saved.communityLabel || 'Join the community');
  const [communityText, setCommunityText] = useState(saved.communityText || '');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState('checked_in');
  const [resend, setResend] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [counts, setCounts] = useState(null);
  const [busy, setBusy] = useState('');
  const [confirming, setConfirming] = useState(false);

  const feedbackValid = isHttps(feedbackUrl);
  const communityValid = !communityUrl.trim() || isHttps(communityUrl);
  const body = (extra) => ({
    feedback_url: feedbackUrl.trim(),
    community_url: communityUrl.trim(),
    community_label: communityLabel.trim(),
    community_text: communityText.trim(),
    message,
    audience,
    ids: audience === 'selected' ? selectedIds : undefined,
    resend,
    ...extra,
  });

  // Recount whenever who it goes to changes.
  useEffect(() => {
    let cancelled = false;
    if (audience === 'selected' && selectedIds.length === 0) {
      setCounts({ matching: 0, already_sent: 0, recipients: 0 });
      return undefined;
    }
    setCounts(null);
    adminRegistrationApi
      .sendPostEventEmail(eventId, {
        audience,
        ids: audience === 'selected' ? selectedIds : undefined,
        resend,
        dry_run: true,
      })
      .then((res) => !cancelled && setCounts(res))
      .catch(() => !cancelled && setCounts({ error: true }));
    return () => {
      cancelled = true;
    };
  }, [eventId, audience, resend, selectedIds]);

  const remember = () => {
    try {
      localStorage.setItem(
        `${PREF_KEY}.${eventId}`,
        JSON.stringify({ feedbackUrl: feedbackUrl.trim(), communityUrl: communityUrl.trim(), communityLabel, communityText }),
      );
    } catch {
      /* private mode: nothing to remember */
    }
  };

  const sendTest = async () => {
    setBusy('test');
    try {
      const res = await adminRegistrationApi.sendPostEventEmail(eventId, body({ test_email: testEmail.trim() }));
      remember();
      if (res.sent) toast.success(`Test sent to ${testEmail.trim()}`);
      else toast.error('The test was not sent. Check that email sending is configured.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send the test');
    } finally {
      setBusy('');
    }
  };

  const send = async () => {
    setBusy('send');
    try {
      const res = await adminRegistrationApi.sendPostEventEmail(eventId, body());
      remember();
      if (res.failed) toast.error(`Sent to ${res.sent}. ${res.failed} failed: open this again and send, they will be retried.`);
      else toast.success(`Sent to ${res.sent} ${res.sent === 1 ? 'person' : 'people'}`);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send the email');
      setConfirming(false);
    } finally {
      setBusy('');
    }
  };

  const recipients = counts?.recipients ?? 0;
  const canSend = feedbackValid && communityValid && recipients > 0 && !busy;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="post-event-title"
        className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="post-event-title" className="text-lg font-bold text-slate-900">Send the after-event email</h2>
            <p className="mt-1 text-xs text-slate-500">
              A thank-you for {eventTitle} with a feedback form button and, if you add one, a community link. Wording is edited under Email Templates.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={!!busy} className="text-slate-400 hover:text-slate-600 disabled:opacity-50" aria-label="Close">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <label className="ui-label" htmlFor="pe-feedback">Feedback form link</label>
        <input id="pe-feedback" type="url" inputMode="url" className={`${inputCls} font-mono text-sm`} placeholder="https://docs.google.com/forms/…" value={feedbackUrl} onChange={(e) => setFeedbackUrl(e.target.value)} disabled={!!busy} autoFocus />
        {feedbackUrl && !feedbackValid && <p className="mt-1 text-xs font-medium text-gdg-red">Paste the full link, starting with https://</p>}

        <label className="ui-label mt-4" htmlFor="pe-community">Community link (optional)</label>
        <input id="pe-community" type="url" inputMode="url" className={`${inputCls} font-mono text-sm`} placeholder="https://…" value={communityUrl} onChange={(e) => setCommunityUrl(e.target.value)} disabled={!!busy} />
        {!communityValid && <p className="mt-1 text-xs font-medium text-gdg-red">Paste the full link, starting with https://</p>}

        {communityUrl.trim() && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="ui-label" htmlFor="pe-community-label">Community button text</label>
              <input id="pe-community-label" type="text" maxLength={80} className={inputCls} value={communityLabel} onChange={(e) => setCommunityLabel(e.target.value)} disabled={!!busy} />
            </div>
            <div>
              <label className="ui-label" htmlFor="pe-community-text">One line about it (optional)</label>
              <input id="pe-community-text" type="text" maxLength={300} className={inputCls} value={communityText} onChange={(e) => setCommunityText(e.target.value)} disabled={!!busy} />
            </div>
          </div>
        )}

        <label className="ui-label mt-4" htmlFor="pe-note">Short note (optional)</label>
        <textarea id="pe-note" className={`${inputCls} min-h-[80px] resize-y`} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} disabled={!!busy} />

        <fieldset className="mt-4">
          <legend className="ui-label">Send to</legend>
          <label className="mt-1 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="radio" name="pe-audience" checked={audience === 'checked_in'} onChange={() => setAudience('checked_in')} disabled={!!busy} className="h-4 w-4 border-slate-300 text-gdg-blue" />
            Everyone who checked in
          </label>
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="radio" name="pe-audience" checked={audience === 'selected'} onChange={() => setAudience('selected')} disabled={!!busy || selectedIds.length === 0} className="h-4 w-4 border-slate-300 text-gdg-blue" />
            Only the {selectedIds.length} selected registration(s)
            {selectedIds.length === 0 && <span className="text-xs text-slate-500">(none selected)</span>}
          </label>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={resend} onChange={(e) => setResend(e.target.checked)} disabled={!!busy} className="h-4 w-4 rounded border-slate-300 text-gdg-blue" />
            Also resend to people who already received it
          </label>
        </fieldset>

        <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 ring-1 ring-emerald-200/70" aria-live="polite">
          {counts === null && 'Counting recipients…'}
          {counts?.error && 'Could not count recipients.'}
          {counts && !counts.error && (
            <>
              <strong>{recipients}</strong> {recipients === 1 ? 'person' : 'people'} will get this email.
              {counts.already_sent > 0 && !resend && <span> {counts.already_sent} already received it and will be skipped.</span>}
              {audience === 'selected' && counts.matching < selectedIds.length && (
                <span> {selectedIds.length - counts.matching} selected are not shortlisted, confirmed or attended and will be skipped.</span>
              )}
            </>
          )}
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 p-3">
          <label className="ui-label" htmlFor="pe-test">Send a test first</label>
          <div className="flex flex-wrap gap-2">
            <input id="pe-test" type="email" className={`${inputCls} min-w-0 flex-1`} placeholder="you@example.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} disabled={!!busy} />
            <button type="button" className="ui-btn-secondary !px-4 !py-2 text-sm disabled:opacity-50" onClick={sendTest} disabled={!!busy || !feedbackValid || !communityValid || !/^\S+@\S+\.\S+$/.test(testEmail.trim())}>
              {busy === 'test' ? 'Sending…' : 'Send test'}
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={!!busy} className="ui-btn-secondary !px-4 !py-2 text-sm disabled:opacity-50">Cancel</button>
          {confirming ? (
            <button type="button" onClick={send} disabled={!canSend} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
              {busy === 'send' ? 'Sending…' : `Yes, send to ${recipients} now`}
            </button>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} disabled={!canSend} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
              Send to {recipients} {recipients === 1 ? 'person' : 'people'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

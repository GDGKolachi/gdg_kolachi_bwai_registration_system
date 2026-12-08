import { useState } from 'react';
import AnswerList from '../../../../shared/forms/AnswerList';
import {
  OUTCOME_STYLES,
  RESULT_DOT,
  describeActivity,
  shortDate,
  sourceLabel,
  timeOf,
} from '../attendees-labels';

/** Steps shown along the top of a card, from what the registration went through. */
function steps(e) {
  const r = e.registration;
  if (!r) return [];
  const out = [{ label: 'Registered', done: true }];
  if (r.status === 'rejected') return [...out, { label: 'Not selected', bad: true }];
  const seated = ['shortlisted', 'confirmed', 'attended'].includes(r.status) || r.checked_in;
  out.push({ label: r.status === 'pending' ? 'Pending review' : 'Selected', done: seated });
  if (r.acknowledged || r.acknowledgement_expired) {
    out.push({ label: r.acknowledgement_expired ? 'Spot released' : 'Confirmed spot', done: r.acknowledged, bad: r.acknowledgement_expired });
  }
  if (seated) {
    const noShow = e.outcome.key === 'no_show';
    out.push({
      label: r.checked_in ? 'Checked in' : noShow ? 'No check-in' : 'Check-in',
      done: r.checked_in,
      bad: noShow,
    });
  }
  if (r.deleted_at) out.push({ label: 'Removed', bad: true });
  return out;
}

const VISIBLE = 6;

/** Accepted (not voided) actions and their points at this one event. */
function eventTotals(actions = []) {
  return actions.reduce(
    (t, a) => ({ activities: t.activities + (a.count ?? 1), points: t.points + (a.points ?? 0) }),
    { activities: 0, points: 0 },
  );
}

/**
 * One event in an attendee's history: what happened there and nowhere else.
 * The header always shows the outcome and that event's activities and points;
 * the body (steps, actions, timeline) folds away.
 */
export default function EventHistoryCard({ entry, open, onToggle }) {
  const [showAll, setShowAll] = useState(false);
  const { event, registration: r, outcome, team, assessment, credits, actions, timeline, forms = [] } = entry;
  const shown = showAll ? timeline : timeline.slice(-VISIBLE);
  const totals = eventTotals(actions);
  const bodyId = `event-${event.id}-body`;

  const facts = [
    r?.registration_mode === 'team' ? (r.is_captain ? 'Team captain' : 'Team member') : null,
    team ? `Team ${team.number}${team.name ? ` · ${team.name}` : ''}` : null,
    r?.domain ? `Domain: ${r.domain}` : null,
    r?.track ? `Track: ${r.track}` : null,
    assessment ? `Hiring score ${assessment.score}/${assessment.max_score}` : null,
    credits?.redeemed_at ? 'Credits redeemed' : credits ? 'Credits sent' : null,
  ].filter(Boolean);

  return (
    <article className="ui-card overflow-hidden">
      <h3>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={bodyId}
          className={`flex w-full flex-wrap items-start justify-between gap-3 bg-slate-50/70 px-4 py-3 text-left hover:bg-slate-100/70 ${open ? 'border-b border-slate-100' : ''}`}>
          <span className="flex min-w-0 items-start gap-2">
            <span aria-hidden className={`mt-0.5 text-xs text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
            <span className="min-w-0">
              <span className="block font-semibold text-slate-900">{event.title}</span>
              <span className="block text-xs font-normal text-slate-500">
                {[event.type, shortDate(event.date), event.is_online ? 'Online' : event.venue].filter(Boolean).join(' · ')}
              </span>
            </span>
          </span>
          <span className="flex shrink-0 flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700 ring-1 ring-slate-200">
              {totals.activities} {totals.activities === 1 ? 'activity' : 'activities'} · {totals.points} pts
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${OUTCOME_STYLES[outcome.key] ?? OUTCOME_STYLES.applied}`}>
              {outcome.label}
            </span>
          </span>
        </button>
      </h3>

      {open && (
      <div id={bodyId}>

      {r && (
        <ol className="flex flex-wrap gap-1.5 px-4 pt-3 text-xs" aria-label="Registration steps">
          {steps(entry).map((s, i) => (
            <li key={i} className={`rounded-md px-2 py-0.5 font-medium ${
              s.bad ? 'bg-rose-50 text-rose-800' : s.done ? 'bg-gdg-blue/10 text-gdg-blue' : 'bg-slate-100 text-slate-500'
            }`}>
              {s.label}
            </li>
          ))}
        </ol>
      )}

      {(facts.length > 0 || actions.length > 0) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 pt-3 text-sm text-slate-600">
          {facts.map((f) => <span key={f}>{f}</span>)}
          {actions.map((a) => (
            <span key={a.action_id} className="font-medium text-slate-800">
              {a.name}{a.count > 1 ? ` ×${a.count}` : ''}{a.points ? ` · ${a.points} pts` : ''}
            </span>
          ))}
        </div>
      )}

      {forms.length > 0 && (
        <details className="mx-4 mt-3 rounded-lg bg-slate-50 ring-1 ring-slate-200">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-slate-800">
            Form responses ({forms.length})
          </summary>
          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            {forms.map((f) => (
              <li key={f.id} className="px-3 py-3">
                <p className={`text-sm font-semibold ${f.voided ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{f.form_name}</p>
                <p className="mb-2 text-xs text-slate-500">
                  Sent {timeOf(f.submitted_at)}
                  {f.revision > 1 ? ` · edited ${f.revision - 1}× (last ${timeOf(f.updated_at)})` : ''}
                  {f.voided ? ' · voided' : ''}
                </p>
                <AnswerList answers={f.answers} compact />
              </li>
            ))}
          </ul>
        </details>
      )}

      {timeline.length > 0 ? (
        <ol className="px-4 py-3">
          {timeline.length > VISIBLE && !showAll && (
            <li>
              <button type="button" className="mb-1 text-xs font-semibold text-gdg-blue hover:underline" onClick={() => setShowAll(true)}>
                Show {timeline.length - VISIBLE} earlier
              </button>
            </li>
          )}
          {shown.map((t) => (
            <li key={t.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 border-t border-dashed border-slate-100 py-1.5 text-sm first:border-t-0 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <span className={`mt-1.5 h-2 w-2 rounded-full ${RESULT_DOT[t.result] ?? RESULT_DOT.info}`} aria-hidden />
              <span className={`min-w-0 ${t.voided ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                {describeActivity(t)}
                {t.result === 'rejected' && t.reason && t.kind !== 'qr_action.voided' && (
                  <span className="text-slate-500"> ({t.reason})</span>
                )}
                <span className="block text-xs text-slate-400">
                  {sourceLabel(t.source)}{t.actor_name ? ` · ${t.actor_name}` : ''}
                </span>
              </span>
              <time className="col-start-2 whitespace-nowrap text-xs tabular-nums text-slate-400 sm:col-start-auto">
                {timeOf(t.occurred_at)}
              </time>
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-4 py-3 text-sm text-slate-500">No recorded activity.</p>
      )}
      </div>
      )}
    </article>
  );
}

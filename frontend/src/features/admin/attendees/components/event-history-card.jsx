import { useState } from 'react';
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

/** One event in an attendee's history: what happened there and nowhere else. */
export default function EventHistoryCard({ entry }) {
  const [showAll, setShowAll] = useState(false);
  const { event, registration: r, outcome, team, assessment, credits, actions, timeline } = entry;
  const shown = showAll ? timeline : timeline.slice(-VISIBLE);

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
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{event.title}</h3>
          <p className="text-xs text-slate-500">
            {[event.type, shortDate(event.date), event.is_online ? 'Online' : event.venue].filter(Boolean).join(' · ')}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${OUTCOME_STYLES[outcome.key] ?? OUTCOME_STYLES.applied}`}>
          {outcome.label}
        </span>
      </header>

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
    </article>
  );
}

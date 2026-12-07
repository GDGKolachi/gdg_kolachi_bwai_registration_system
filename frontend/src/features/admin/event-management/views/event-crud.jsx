import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { adminEventApi } from '../admin-event-api';
import { useAdminEvents, useCreateEvent, useUpdateEvent, useDeleteEvent } from '../admin-event-repository';
import { validateEventForm } from '../admin-event-service';
import { useActiveEventTypes } from '../../event-types/event-types-repository';
import { useCurrentUser } from '../../auth/use-current-user';
import { useEmailTemplates } from '../../email-templates/email-templates-repository';
import { DEFAULT_CREDITS_CLAIM_URL, DEFAULT_CREDITS_VIDEO_URL } from './credits-defaults';
import { Link } from 'react-router-dom';
import { EMPTY_ASSESSMENT, optionsToText } from './assessment-defaults';
import AssessmentEditor from '../components/assessment-editor';
import ExtraQuestionsEditor from '../components/extra-questions-editor';
import { FORM_THEMES } from '../../../../shared/hooks/useEventTheme';

const emptyForm = {
  event_type_id: '',
  title: '',
  description: '',
  date: '',
  time: '',
  venue: '',
  map_location: '',
  speakers: [],
  max_capacity: '',
  special_instructions: '',
  status: 'upcoming',
  allow_exceptions: true,
  is_online: false,
  allow_team_registration: false,
  tracks: [],
  slots: [],
  acknowledgement_deadline: '',
  acknowledgement_locked: false,
  credits_enabled: false,
  credits_claim_url: DEFAULT_CREDITS_CLAIM_URL,
  credits_video_url: DEFAULT_CREDITS_VIDEO_URL,
  meeting_url: '',
  meeting_details: '',
  meeting_reminder_enabled: true,
  meeting_reminder_minutes: 30,
  email_theme: '',
  motivation_label: '',
  form_theme: '',
  assessment: EMPTY_ASSESSMENT,
  extra_questions: [],
};

const badgeColors = {
  open: 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200/70',
  registration_open: 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200/70',
  closed: 'bg-rose-50 text-rose-900 ring-1 ring-rose-200/70',
  upcoming: 'bg-sky-50 text-sky-900 ring-1 ring-sky-200/70',
  completed: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200/80',
  disabled: 'bg-amber-50 text-amber-900 ring-1 ring-amber-200/70',
};

function ChipInput({ label, items, onChange, placeholder }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    if ((items || []).includes(v)) {
      setDraft('');
      return;
    }
    onChange([...(items || []), v]);
    setDraft('');
  };
  const remove = (i) => onChange(items.filter((_, j) => j !== i));
  return (
    <div className="mb-5">
      <label className="ui-label-sentence">{label}</label>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {(items || []).map((it, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            {it}
            <button type="button" className="text-slate-400 hover:text-gdg-red" onClick={() => remove(i)} aria-label="Remove">×</button>
          </span>
        ))}
        {(items || []).length === 0 && (
          <span className="text-xs text-slate-400">No items added yet.</span>
        )}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder={placeholder}
          className="ui-input flex-1"
        />
        <button type="button" className="ui-btn-secondary" onClick={add}>Add</button>
      </div>
    </div>
  );
}

function formatSentAt(iso) {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/**
 * Online-only settings: the meeting itself (link + free-text details that go
 * in every email) and the automatic "starting soon" reminder.
 */
function OnlineMeetingSection({ form, setForm, errors, editingId, inputCls }) {
  const [busy, setBusy] = useState(null);
  const { user } = useCurrentUser();
  const [testOpen, setTestOpen] = useState(false);
  const [testEmail, setTestEmail] = useState(user?.email ?? '');

  const run = async (kind) => {
    if (kind === 'now' && !confirm('Email the join reminder to every shortlisted/confirmed attendee who has not checked in yet? Save any changes first.')) return;
    setBusy(kind);
    try {
      if (kind === 'test') {
        const res = await adminEventApi.sendMeetingReminderTest(editingId, testEmail.trim());
        if (res.sent) {
          toast.success(`Test reminder sent to ${res.to}`);
          setTestOpen(false);
        } else {
          toast.error('Test reminder could not be sent');
        }
      } else {
        const res = await adminEventApi.sendMeetingReminder(editingId);
        setForm((f) => ({ ...f, meeting_reminder_sent_at: new Date().toISOString(), meeting_reminder_sent_count: res.sent }));
        toast.success(`Reminder sent to ${res.sent} of ${res.recipients ?? res.sent} attendees`);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send reminder');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50/30 p-4">
      <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-sky-900">Online session</div>
      <div className="mb-4">
        <label className="ui-label-sentence" htmlFor="w-meeting-url">Meeting link</label>
        <input id="w-meeting-url" type="text" inputMode="url" value={form.meeting_url} onChange={(e) => setForm((f) => ({ ...f, meeting_url: e.target.value }))} placeholder="https://meet.google.com/abc-defg-hij" className={inputCls} />
        <div className="mt-1 text-xs text-slate-400">Google Meet, Zoom, YouTube Live… Only shortlisted attendees see it, in their emails and on their personal join page.</div>
        {errors.meeting_url && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.meeting_url}</div>}
      </div>
      <div className="mb-4">
        <label className="ui-label-sentence" htmlFor="w-meeting-details">Meeting details</label>
        <textarea id="w-meeting-details" value={form.meeting_details} onChange={(e) => setForm((f) => ({ ...f, meeting_details: e.target.value }))} rows={4} placeholder={'Meeting ID: abc-defg-hij\nPasscode: 123456\nDial-in: +1 555 0100\n7:00 PM Talk 1 · 8:00 PM Talk 2'} className={`${inputCls} resize-y`} />
        <div className="mt-1 text-xs text-slate-400">Meeting ID, passcode, dial-in, agenda. Shown as written (line breaks kept) in the emails and on the join page.</div>
      </div>
      <label className="flex items-start gap-2 cursor-pointer">
        <input type="checkbox" checked={!!form.meeting_reminder_enabled} onChange={(e) => setForm((f) => ({ ...f, meeting_reminder_enabled: e.target.checked }))} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30" />
        <span className="text-sm text-slate-700">
          Email a reminder{' '}
          <select value={form.meeting_reminder_minutes} onChange={(e) => setForm((f) => ({ ...f, meeting_reminder_minutes: Number(e.target.value) }))} className="mx-1 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-sm">
            {[15, 30, 45, 60, 120].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
          before it starts
        </span>
      </label>
      <div className="mt-1 ml-6 text-xs text-slate-400">
        Goes once to every shortlisted/confirmed attendee, with the meeting details and their personal &quot;Check in &amp; join&quot; link. Date and time are Pakistan time (PKT).
        Attendees can check themselves in from 15 minutes before the start until 4 hours after.
      </div>
      {editingId && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-sky-100 pt-3">
          <span className="mr-auto text-xs text-slate-500">
            {form.meeting_reminder_sent_at
              ? <>Reminder sent {formatSentAt(form.meeting_reminder_sent_at)} to <strong>{form.meeting_reminder_sent_count}</strong> attendees.</>
              : 'Reminder not sent yet.'}
          </span>
          <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" disabled={!!busy} onClick={() => setTestOpen((o) => !o)}>
            Send test email
          </button>
          <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" disabled={!!busy} onClick={() => run('now')}>
            {busy === 'now' ? 'Sending…' : 'Send reminder now'}
          </button>
          {testOpen && (
            <div className="flex w-full items-center gap-2">
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                onKeyDown={(e) => {
                  // Enter would submit the whole event form.
                  if (e.key === 'Enter') { e.preventDefault(); if (/^\S+@\S+\.\S+$/.test(testEmail.trim())) run('test'); }
                }}
                placeholder="you@example.com"
                aria-label="Send the test reminder to"
                className={`${inputCls} flex-1 !py-1.5 text-sm`}
                autoFocus
              />
              <button
                type="button"
                className="ui-btn-primary !px-3 !py-1.5 text-xs"
                disabled={!!busy || !/^\S+@\S+\.\S+$/.test(testEmail.trim())}
                onClick={() => run('test')}
              >
                {busy === 'test' ? 'Sending…' : 'Send test'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function EventCrud() {
  const { data: events, isLoading } = useAdminEvents();
  const { data: eventTypes } = useActiveEventTypes();
  const { data: emailConfig } = useEmailTemplates();
  const createMutation = useCreateEvent();
  const updateMutation = useUpdateEvent();
  const deleteMutation = useDeleteEvent();

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const typesBySlug = useMemo(() => {
    const out = {};
    (eventTypes || []).forEach((t) => { out[t.id] = t; });
    return out;
  }, [eventTypes]);

  const currentTypeSlug = typesBySlug[form.event_type_id]?.slug;

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, event_type_id: eventTypes?.[0]?.id || '' });
    setErrors({});
    setShowModal(true);
  };

  const openEdit = (w) => {
    setEditingId(w.id);
    setForm({
      event_type_id: w.event_type_id ?? w.event_type?.id ?? '',
      title: w.title,
      description: w.description,
      date: w.date,
      time: w.time,
      venue: w.venue,
      map_location: w.map_location ?? '',
      speakers: w.speakers ?? [],
      max_capacity: w.max_capacity ?? w.maxCapacity,
      special_instructions: w.special_instructions ?? '',
      status: w.status,
      allow_exceptions: w.allow_exceptions ?? true,
      is_online: w.is_online ?? false,
      allow_team_registration: w.allow_team_registration ?? false,
      tracks: w.tracks ?? [],
      slots: w.slots ?? [],
      acknowledgement_deadline: w.acknowledgement_deadline ? w.acknowledgement_deadline.slice(0, 16) : '',
      acknowledgement_locked: w.acknowledgement_locked ?? false,
      credits_enabled: w.credits_enabled ?? false,
      credits_claim_url: w.credits_claim_url ?? '',
      credits_video_url: w.credits_video_url ?? '',
      meeting_url: w.meeting_url ?? '',
      meeting_details: w.meeting_details ?? '',
      meeting_reminder_enabled: w.meeting_reminder_enabled ?? false,
      meeting_reminder_minutes: w.meeting_reminder_minutes ?? 30,
      meeting_reminder_sent_at: w.meeting_reminder_sent_at ?? null,
      meeting_reminder_sent_count: w.meeting_reminder_sent_count ?? 0,
      email_theme: w.email_theme ?? '',
      motivation_label: w.motivation_label ?? '',
      extra_questions: (w.extra_questions || []).map((q) => ({ ...q, optionsText: (q.options || []).join('\n') })),
      form_theme: w.form_theme ?? '',
      assessment: w.assessment
        ? {
            ...EMPTY_ASSESSMENT,
            ...w.assessment,
            questions: (w.assessment.questions || []).map((q) => ({
              ...q,
              optionsText: q.type === 'choice' ? optionsToText(q.options) : '',
            })),
          }
        : EMPTY_ASSESSMENT,
    });
    setErrors({});
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const v = validateEventForm(form);
    if ((form.extra_questions || []).some((q) => !q.label?.trim())) v.extra_questions = 'Every extra question needs its text.';
    else if ((form.extra_questions || []).some((q) => (q.options || []).length < 2)) v.extra_questions = 'Each extra question needs at least two options.';
    if (form.assessment?.enabled) {
      const qs = form.assessment.questions || [];
      if (qs.length === 0) v.assessment = 'Add at least one question, or untick the hiring block.';
      else if (qs.some((q) => !q.label?.trim())) v.assessment = 'Every question needs its text.';
      else if (qs.some((q) => q.type === 'choice' && (q.options || []).length < 2)) v.assessment = 'Each multiple choice question needs at least two options.';
    }
    setErrors(v);
    if (Object.keys(v).length > 0) return;

    try {
      const payload = {
        ...form,
        max_capacity: Number(form.max_capacity),
        map_location: form.map_location || null,
        special_instructions: form.special_instructions || null,
        speakers: form.speakers.filter((s) => s.name?.trim()),
        allow_team_registration: currentTypeSlug === 'hackathon' && !!form.allow_team_registration,
        tracks: currentTypeSlug === 'community-lounge' ? form.tracks : null,
        slots: currentTypeSlug === 'community-lounge' ? form.slots : null,
        acknowledgement_deadline: form.acknowledgement_deadline || null,
        acknowledgement_locked: form.acknowledgement_locked,
        credits_enabled: !!form.credits_enabled,
        credits_claim_url: form.credits_claim_url?.trim() || null,
        credits_video_url: form.credits_video_url?.trim() || null,
        meeting_url: form.is_online ? form.meeting_url?.trim() || null : null,
        meeting_details: form.is_online ? form.meeting_details?.trim() || null : null,
        meeting_reminder_enabled: form.is_online && !!form.meeting_reminder_enabled,
        meeting_reminder_minutes: Number(form.meeting_reminder_minutes) || 30,
        email_theme: form.email_theme || null,
        motivation_label: form.motivation_label?.trim() || null,
        extra_questions: (form.extra_questions || []).map(({ id, label, options }) => ({ id, label, options })),
        form_theme: form.form_theme || null,
        // Drop the editing-only optionsText; an untouched, empty block clears the column.
        assessment:
          form.assessment?.enabled || form.assessment?.questions?.length
            ? {
                ...form.assessment,
                questions: form.assessment.questions.map(({ id, type, label, options }) =>
                  type === 'choice' ? { id, type, label, options } : { id, type, label },
                ),
              }
            : null,
      };
      delete payload.meeting_reminder_sent_at;
      delete payload.meeting_reminder_sent_count;
      if (editingId) {
        await updateMutation.mutateAsync({ id: editingId, data: payload });
        toast.success('Event updated');
      } else {
        await createMutation.mutateAsync(payload);
        toast.success('Event created');
      }
      setShowModal(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save event');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this event?')) return;
    try {
      await deleteMutation.mutateAsync(id);
      toast.success('Event deleted');
    } catch {
      toast.error('Failed to delete event');
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-gdg-blue" aria-hidden />
          Loading events…
        </div>
      </div>
    );
  }

  const eventList = Array.isArray(events) ? events : events?.data || [];
  const totalPages = Math.ceil(eventList.length / itemsPerPage);
  const paginated = eventList.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const inputCls = 'ui-input';

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="admin-page-head mb-0">
          <h1>Events</h1>
          <p>Create and manage events of every type — workshops, talks, community lounges and hackathons.</p>
        </div>
        <button type="button" className="ui-btn-primary w-full shrink-0 sm:w-auto" onClick={openCreate}>
          + New event
        </button>
      </div>

      <div className="ui-table-wrap">
        <table className="ui-table min-w-[36rem]">
          <thead>
            <tr>
              <th>Title</th>
              <th>Type</th>
              <th>Date</th>
              <th>Venue</th>
              <th>Capacity</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {paginated.map((w) => (
              <tr key={w.id}>
                <td className="font-semibold text-slate-900">{w.title}</td>
                <td className="text-slate-700">{w.event_type?.name ?? '—'}</td>
                <td className="tabular-nums text-slate-700">{w.date}</td>
                <td className="max-w-[10rem] truncate text-slate-700" title={w.venue}>{w.venue}</td>
                <td className="tabular-nums">{w.max_capacity ?? w.maxCapacity}</td>
                <td>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${badgeColors[w.status] || ''}`}>{w.status}</span>
                </td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    {w.assessment?.enabled && (
                      <Link to={`/admin/assessments/${w.id}`} className="ui-btn-secondary !px-3 !py-1.5 text-xs no-underline">Hiring</Link>
                    )}
                    <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => openEdit(w)}>Edit</button>
                    <button type="button" className="ui-btn-danger !px-3 !py-1.5 text-xs" onClick={() => handleDelete(w.id)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 border-t border-slate-100 px-4 py-4">
            <button type="button" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1} className="ui-btn-secondary !px-3 !py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
            {Array.from({ length: totalPages }, (_, i) => (
              <button key={i + 1} type="button" onClick={() => setCurrentPage(i + 1)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${currentPage === i + 1 ? 'bg-gdg-blue text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>{i + 1}</button>
            ))}
            <button type="button" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="ui-btn-secondary !px-3 !py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40">Next</button>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setShowModal(false)} role="presentation">
          <div className="ui-card max-h-[min(90dvh,90vh)] w-full max-w-lg overflow-y-auto rounded-b-none rounded-t-2xl p-5 shadow-2xl sm:rounded-2xl sm:p-8" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2 className="mb-6 text-xl font-bold tracking-tight text-slate-900">{editingId ? 'Edit event' : 'Create event'}</h2>
            <form onSubmit={handleSubmit}>
              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="e-type">Event type *</label>
                <select id="e-type" value={form.event_type_id} onChange={(e) => setForm((f) => ({ ...f, event_type_id: e.target.value }))} className={inputCls}>
                  <option value="">Select event type</option>
                  {(eventTypes || []).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                {errors.event_type_id && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.event_type_id}</div>}
                {currentTypeSlug && (
                  <div className="mt-1 text-xs text-slate-500">
                    {currentTypeSlug === 'community-lounge' && 'Community Lounge — registrants will pick a track and slot.'}
                    {currentTypeSlug === 'hackathon' && 'Hackathon — registrants will pick a domain and choose from 15 roles. Team formation rules can be configured under Teams once the event is created.'}
                    {currentTypeSlug === 'workshop' && 'Workshop — standard registration form.'}
                    {currentTypeSlug === 'talks' && 'Talks — standard registration form.'}
                  </div>
                )}
              </div>

              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="w-title">Title</label>
                <input id="w-title" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className={inputCls} />
                {errors.title && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.title}</div>}
              </div>
              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="w-desc">Description</label>
                <textarea id="w-desc" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={3} className={`${inputCls} resize-y`} />
                <div className="mt-1 text-xs text-slate-400">Supports **bold**, *italic*, lists, and markdown formatting</div>
                {errors.description && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.description}</div>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="mb-5">
                  <label className="ui-label-sentence" htmlFor="w-date">Date</label>
                  <input id="w-date" type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className={inputCls} />
                  {errors.date && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.date}</div>}
                </div>
                <div className="mb-5">
                  <label className="ui-label-sentence" htmlFor="w-time">Time</label>
                  <input id="w-time" type="time" value={form.time} onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))} className={inputCls} />
                  {errors.time && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.time}</div>}
                </div>
              </div>
              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="w-venue">Venue</label>
                <input id="w-venue" value={form.venue} onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))} className={inputCls} />
                {errors.venue && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.venue}</div>}
              </div>
              <div className="mb-5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.is_online} onChange={(e) => setForm((f) => ({ ...f, is_online: e.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30" />
                  <span className="text-sm text-slate-700">This is an online event</span>
                </label>
                <div className="mt-1 ml-6 text-xs text-slate-400">When checked, shortlisting emails will skip the QR ticket and show a join-link instead.</div>
              </div>
              {form.is_online && (
                <OnlineMeetingSection form={form} setForm={setForm} errors={errors} editingId={editingId} inputCls={inputCls} />
              )}
              {currentTypeSlug === 'hackathon' && (
                <div className="mb-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={!!form.allow_team_registration} onChange={(e) => setForm((f) => ({ ...f, allow_team_registration: e.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30" />
                    <span className="text-sm text-slate-700">Allow team registration</span>
                  </label>
                  <div className="mt-1 ml-6 text-xs text-slate-400">Off (default): attendees go straight to the individual form. On: they choose between registering as an individual or registering a team.</div>
                </div>
              )}
              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="w-map">Map Location</label>
                <input id="w-map" value={form.map_location} onChange={(e) => setForm((f) => ({ ...f, map_location: e.target.value }))} placeholder="e.g. 24.8607,67.0011 or venue name" className={inputCls} />
                <div className="mt-1 text-xs text-slate-400">
                  Accepted formats: <strong>lat,lng</strong> (e.g. 24.8607,67.0011), <strong>Google Maps URL</strong>, or a <strong>place name</strong>.
                </div>
              </div>

              <div className="mb-5">
                <div className="flex items-center justify-between mb-2">
                  <label className="ui-label-sentence mb-0">Speakers / Facilitators</label>
                  <button type="button" className="text-xs font-semibold text-gdg-blue hover:underline" onClick={() => setForm((f) => ({ ...f, speakers: [...f.speakers, { name: '', role: '', photo_url: '' }] }))}>+ Add speaker</button>
                </div>
                {form.speakers.map((speaker, i) => (
                  <div key={i} className="mb-2 flex gap-2 items-start">
                    <input value={speaker.name} onChange={(e) => { const updated = [...form.speakers]; updated[i] = { ...updated[i], name: e.target.value }; setForm((f) => ({ ...f, speakers: updated })); }} placeholder="Name" className={`${inputCls} flex-1`} />
                    <input value={speaker.role} onChange={(e) => { const updated = [...form.speakers]; updated[i] = { ...updated[i], role: e.target.value }; setForm((f) => ({ ...f, speakers: updated })); }} placeholder="Role" className={`${inputCls} flex-1`} />
                    <input value={speaker.photo_url} onChange={(e) => { const updated = [...form.speakers]; updated[i] = { ...updated[i], photo_url: e.target.value }; setForm((f) => ({ ...f, speakers: updated })); }} placeholder="Photo URL (optional)" className={`${inputCls} flex-1`} />
                    <button type="button" className="mt-2 text-sm text-gdg-red hover:text-gdg-red/80" onClick={() => setForm((f) => ({ ...f, speakers: f.speakers.filter((_, j) => j !== i) }))} title="Remove speaker">×</button>
                  </div>
                ))}
                {form.speakers.length === 0 && (
                  <div className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-center text-xs text-slate-400">No speakers added yet</div>
                )}
              </div>

              {currentTypeSlug === 'community-lounge' && (
                <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/30 p-4">
                  <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-amber-900">Community Lounge options</div>
                  <ChipInput
                    label="Tracks"
                    items={form.tracks}
                    onChange={(items) => setForm((f) => ({ ...f, tracks: items }))}
                    placeholder="Add a track (e.g. AI, Cloud, Mobile) and press Enter"
                  />
                  <ChipInput
                    label="Slots"
                    items={form.slots}
                    onChange={(items) => setForm((f) => ({ ...f, slots: items }))}
                    placeholder="Add a slot (e.g. 10:00-11:00) and press Enter"
                  />
                </div>
              )}

              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="w-special">Special Instructions (included in ticket email)</label>
                <textarea id="w-special" value={form.special_instructions} onChange={(e) => setForm((f) => ({ ...f, special_instructions: e.target.value }))} rows={3} placeholder="e.g. Bring your laptop with Python 3.10+ installed." className={`${inputCls} resize-y`} />
                <div className="mt-1 text-xs text-slate-400">This message will appear in the shortlisting email sent to participants. Supports line breaks.</div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="mb-5">
                  <label className="ui-label-sentence" htmlFor="w-cap">Max capacity</label>
                  <input id="w-cap" type="number" min="1" value={form.max_capacity} onChange={(e) => setForm((f) => ({ ...f, max_capacity: e.target.value }))} className={inputCls} />
                  {errors.max_capacity && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.max_capacity}</div>}
                </div>
                <div className="mb-5">
                  <label className="ui-label-sentence" htmlFor="w-status">Status</label>
                  <select id="w-status" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className={inputCls}>
                    <option value="upcoming">Upcoming</option>
                    <option value="open">Open</option>
                    <option value="closed">Closed</option>
                    <option value="completed">Completed</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </div>
              </div>
              <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/30 p-4">
                <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Acknowledgement window</div>
                <div className="mb-3">
                  <label className="ui-label-sentence" htmlFor="w-ack-deadline">Auto-lock deadline</label>
                  <input
                    id="w-ack-deadline"
                    type="datetime-local"
                    value={form.acknowledgement_deadline}
                    onChange={(e) => setForm((f) => ({ ...f, acknowledgement_deadline: e.target.value }))}
                    className={inputCls}
                  />
                  <div className="mt-1 text-xs text-slate-400">
                    After this date/time, shortlisted attendees can no longer confirm their spot. Leave empty for no auto-lock.
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.acknowledgement_locked}
                    onChange={(e) => setForm((f) => ({ ...f, acknowledgement_locked: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-gdg-red focus:ring-gdg-red/30"
                  />
                  <span className="text-sm text-slate-700">Manually lock confirmations now</span>
                </label>
                <div className="mt-1 ml-6 text-xs text-slate-400">
                  Override: immediately block all spot confirmations regardless of the deadline above.
                </div>
              </div>
              <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/30 p-4">
                <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Google Cloud credits</div>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    id="w-credits-enabled"
                    type="checkbox"
                    checked={form.credits_enabled}
                    onChange={(e) => setForm((f) => ({ ...f, credits_enabled: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30"
                  />
                  <span className="text-sm text-slate-700">Send credits email on QR check-in</span>
                </label>
                <div className="mt-1 ml-6 text-xs text-slate-400">
                  The email goes out when someone&apos;s QR code is scanned at check-in. Desk check-in by name does not send it; use the &quot;Send credits email&quot; button there.
                  {form.is_online && ' Online events: it also goes out when an attendee checks in from their personal join link, and the join page shows the credits link straight away.'}
                </div>
                <div className="mt-4">
                  <label className="ui-label-sentence" htmlFor="w-credits-claim">Claim link</label>
                  <input id="w-credits-claim" type="text" inputMode="url" value={form.credits_claim_url} onChange={(e) => setForm((f) => ({ ...f, credits_claim_url: e.target.value }))} placeholder="https://..." className={inputCls} />
                  <div className="mt-1 text-xs text-slate-400">One universal link for everyone at this event. Must start with https://.</div>
                  {errors.credits_claim_url && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.credits_claim_url}</div>}
                </div>
                <div className="mt-4">
                  <label className="ui-label-sentence" htmlFor="w-credits-video">Walkthrough video link (optional)</label>
                  <input id="w-credits-video" type="text" inputMode="url" value={form.credits_video_url} onChange={(e) => setForm((f) => ({ ...f, credits_video_url: e.target.value }))} placeholder="https://youtu.be/..." className={inputCls} />
                  <div className="mt-1 text-xs text-slate-400">An unlisted YouTube link works well. Leave empty to leave the video out of the email.</div>
                  {errors.credits_video_url && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.credits_video_url}</div>}
                </div>
              </div>
              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="w-email-theme">Email theme</label>
                <select id="w-email-theme" value={form.email_theme} onChange={(e) => setForm((f) => ({ ...f, email_theme: e.target.value }))} className={inputCls}>
                  <option value="">
                    Default{emailConfig ? ` (${emailConfig.themes.find((t) => t.id === emailConfig.theme)?.name ?? emailConfig.theme})` : ''}
                  </option>
                  {(emailConfig?.themes ?? [{ id: 'devfest-2026', name: 'DevFest 2026' }, { id: 'build-with-ai', name: 'Build with AI (classic)' }]).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <div className="mt-1 text-xs text-slate-400">How this event&apos;s emails look. The words are edited under Email Templates.</div>
              </div>
              <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/30 p-4">
                <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Registration form</div>
                <div className="mb-4">
                  <label className="ui-label-sentence" htmlFor="w-form-theme">Page theme</label>
                  <select id="w-form-theme" value={form.form_theme} onChange={(e) => setForm((f) => ({ ...f, form_theme: e.target.value }))} className={inputCls}>
                    <option value="">Default (light)</option>
                    {FORM_THEMES.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <div className="mt-1 text-xs text-slate-400">How this event&apos;s public page and registration form look.</div>
                </div>
                <div>
                  <label className="ui-label-sentence" htmlFor="w-motivation-label">Motivation question</label>
                  <input id="w-motivation-label" type="text" maxLength={200} value={form.motivation_label} onChange={(e) => setForm((f) => ({ ...f, motivation_label: e.target.value }))} placeholder="Why do you want to attend this conference?" className={inputCls} />
                  <div className="mt-1 text-xs text-slate-400">Leave empty to use the event type&apos;s default wording. Not shown for community lounges.</div>
                </div>
              </div>
              <ExtraQuestionsEditor
                value={form.extra_questions}
                onChange={(extra_questions) => setForm((f) => ({ ...f, extra_questions }))}
                error={errors.extra_questions}
              />
              <AssessmentEditor
                value={form.assessment}
                onChange={(assessment) => setForm((f) => ({ ...f, assessment }))}
                error={errors.assessment}
              />
              <div className="mb-5">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input id="w-allow-exceptions" type="checkbox" checked={form.allow_exceptions} onChange={(e) => setForm((f) => ({ ...f, allow_exceptions: e.target.checked }))} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30" />
                  <span className="text-sm text-slate-700">Allow exception requests for this event</span>
                </label>
                <div className="mt-1 ml-6 text-xs text-slate-400">When unchecked, attendees cannot submit exception requests targeting this event.</div>
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button type="button" className="ui-btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="ui-btn-primary">{editingId ? 'Update' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

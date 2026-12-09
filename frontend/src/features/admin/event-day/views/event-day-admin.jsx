import { useMemo, useState } from 'react';
import { useAdminEvents } from '../../event-management/admin-event-repository';
import { useCurrentUser } from '../../auth/use-current-user';
import AgendaEditor from '../components/agenda-editor';
import AnnouncementsPanel from '../components/announcements-panel';

const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);

/** The agenda and live announcements attendees see on their My Event page. */
export default function EventDayAdmin() {
  const { can } = useCurrentUser();
  const { data } = useAdminEvents();
  const events = useMemo(() => {
    const list = Array.isArray(data) ? data : data?.data || [];
    // Today's and upcoming events first, then the rest, newest first.
    const t = today();
    return [...list].sort((a, b) => {
      const ua = (a.date || '') >= t;
      const ub = (b.date || '') >= t;
      if (ua !== ub) return ua ? -1 : 1;
      return ua ? String(a.date).localeCompare(String(b.date)) : String(b.date).localeCompare(String(a.date));
    });
  }, [data]);
  const [picked, setEventId] = useState('');
  const eventId = picked || events[0]?.id || '';

  return (
    <div>
      <div className="admin-page-head">
        <h1>Event day</h1>
        <p>The agenda and announcements attendees see on their My Event page, live through the day.</p>
      </div>
      <div className="mb-5 max-w-md">
        <label className="ui-label-sentence" htmlFor="ed-event">Event</label>
        <select id="ed-event" className="ui-input" value={eventId} onChange={(e) => setEventId(e.target.value)}>
          {events.map((e) => <option key={e.id} value={e.id}>{e.title} · {e.date}</option>)}
        </select>
      </div>
      {eventId && (
        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {can('events.manage') ? <AgendaEditor key={`a-${eventId}`} eventId={eventId} /> : <div />}
          <AnnouncementsPanel key={`n-${eventId}`} eventId={eventId} />
        </div>
      )}
    </div>
  );
}

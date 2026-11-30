import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAdminEvents } from '../../event-management/admin-event-repository';
import { checkinApi } from '../checkin-api';
import { useToggleCheckin } from '../checkin-repository';
import { useSendCredits } from '../../credits/credits-repository';
import { scanStatusInfo, errorMessage } from '../../credits/credits-service';
import { useTeams } from '../../teams/teams-repository';

// A hackathon takes applications, so most of its registrations were never
// offered a seat. Only these statuses can turn up on the day — the same set
// the hackathon check-in screen lists.
const HACKATHON_ELIGIBLE_STATUSES = new Set(['shortlisted', 'confirmed', 'attended']);

export default function CheckinView() {
  const { data: events } = useAdminEvents();
  const toggleMutation = useToggleCheckin();
  const sendCredits = useSendCredits();
  const [sendingId, setSendingId] = useState(null);

  const [selectedEvent, setSelectedEvent] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [allAttendees, setAllAttendees] = useState([]);
  const [loading, setLoading] = useState(false);

  const eventList = Array.isArray(events) ? events : events?.data || [];
  const currentEvent = eventList.find((e) => e.id === selectedEvent);
  const isHackathon = currentEvent?.event_type?.slug === 'hackathon';

  // Teams are only fetched for a hackathon, to show each attendee's team.
  const { data: teams } = useTeams(isHackathon ? selectedEvent : '');
  const teamByRegistration = useMemo(() => {
    const map = new Map();
    for (const t of teams || []) {
      for (const m of t.members || []) {
        if (m.registration_id) map.set(m.registration_id, t);
      }
    }
    return map;
  }, [teams]);

  const loadAttendees = useCallback(async (eventId) => {
    if (!eventId) {
      setAllAttendees([]);
      return;
    }
    setLoading(true);
    try {
      const data = await checkinApi.getAll(eventId);
      setAllAttendees(data);
    } catch {
      toast.error('Failed to load attendees');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAttendees(selectedEvent);
  }, [selectedEvent, loadAttendees]);

  const handleToggle = async (registrationId) => {
    try {
      const updated = await toggleMutation.mutateAsync(registrationId);
      setAllAttendees((prev) =>
        prev.map((r) =>
          r.id === registrationId ? { ...r, checked_in: updated.checked_in, checkedIn: updated.checked_in } : r,
        ),
      );
      toast.success(updated.checked_in ? 'Checked in!' : 'Check-in removed');
    } catch {
      toast.error('Failed to update check-in');
    }
  };

  const handleSendCredits = async (registrationId) => {
    setSendingId(registrationId);
    try {
      const view = await sendCredits.mutateAsync(registrationId);
      toast.success(scanStatusInfo(view.email_status).label);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the credits email'));
    } finally {
      setSendingId(null);
    }
  };

  const attendees = isHackathon
    ? allAttendees.filter((r) => HACKATHON_ELIGIBLE_STATUSES.has(r.status))
    : allAttendees;

  const query = searchQuery.trim().toLowerCase();
  const results = query
    ? attendees.filter((r) => {
        const name = (r.attendee?.name || '').toLowerCase();
        const email = (r.attendee?.email || '').toLowerCase();
        return name.includes(query) || email.includes(query);
      })
    : attendees;

  const totalCount = attendees.length;
  const checkedInCount = attendees.filter((r) => r.checked_in ?? r.checkedIn).length;

  const inputCls = 'ui-input';

  return (
    <div>
      <div className="admin-page-head">
        <h1>Day-of check-in</h1>
        <p>Select an event to see all attendees. Use search to filter by name or email.</p>
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="max-w-xs flex-1">
          <label className="ui-label" htmlFor="checkin-event">Event</label>
          <select
            id="checkin-event"
            className={`${inputCls} max-w-md`}
            value={selectedEvent}
            onChange={(e) => {
              setSelectedEvent(e.target.value);
              setSearchQuery('');
            }}
          >
            <option value="">Select event</option>
            {eventList.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}{w.event_type?.name ? ` — ${w.event_type.name}` : ''}
              </option>
            ))}
          </select>
        </div>
        {selectedEvent && (
          <div className="min-w-[12rem] flex-1">
            <label className="ui-label" htmlFor="checkin-q">Filter</label>
            <input id="checkin-q" className={inputCls} placeholder="Filter by name or email…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          </div>
        )}
      </div>

      {selectedEvent && isHackathon && (
        <div className="ui-card-quiet mb-6 border-amber-200/80 bg-amber-50/40 px-5 py-4">
          <div className="text-sm font-semibold text-amber-900">
            Checking in here marks the attendee present and leaves teams as they are.
          </div>
          <p className="mt-1 text-sm text-amber-900/80">
            Anyone without a team stays without one. To check in and auto-assign a team in one step, use the hackathon screen.
          </p>
          <Link to={`/admin/hackathon-checkin/${selectedEvent}`} className="ui-btn-secondary mt-3 inline-block no-underline">
            Go to Hackathon Check-in →
          </Link>
        </div>
      )}

      {selectedEvent && !loading && (
        <div className="mb-4 text-sm font-medium text-slate-600">
          Checked in: <span className="tabular-nums text-slate-900">{checkedInCount}</span> /{' '}
          <span className="tabular-nums">{totalCount}</span>
          {query && <span className="ml-3 text-slate-400">(showing {results.length} matching)</span>}
        </div>
      )}

      {loading && (
        <div className="flex justify-center py-16">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-gdg-blue" aria-hidden />
            Loading attendees…
          </div>
        </div>
      )}

      {selectedEvent && !loading && results.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table min-w-[44rem]">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Organization</th>
                {isHackathon && <th>Team</th>}
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => {
                const isCheckedIn = r.checked_in ?? r.checkedIn;
                const team = teamByRegistration.get(r.id);
                return (
                  <tr key={r.id}>
                    <td className="font-semibold text-slate-900">{r.attendee?.name}</td>
                    <td>{r.attendee?.email}</td>
                    <td className="max-w-[12rem] truncate" title={r.attendee?.university_org}>
                      {r.attendee?.university_org ?? r.attendee?.universityOrg}
                    </td>
                    {isHackathon && (
                      <td>
                        {team ? (
                          <span className="inline-flex whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-900 ring-1 ring-sky-200/70">
                            Team #{team.team_number}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    )}
                    <td>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isCheckedIn
                            ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200/70'
                            : 'bg-amber-50 text-amber-900 ring-1 ring-amber-200/70'
                        }`}
                      >
                        {isCheckedIn ? 'Checked in' : 'Not checked in'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap">
                      <button
                        type="button"
                        className={
                          isCheckedIn
                            ? 'ui-btn-secondary !px-3 !py-1.5 text-xs'
                            : 'rounded-xl bg-gdg-green px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-green-600'
                        }
                        onClick={() => handleToggle(r.id)}
                      >
                        {isCheckedIn ? 'Undo' : 'Check in'}
                      </button>
                      {isCheckedIn && currentEvent?.credits_enabled && (
                        <button
                          type="button"
                          className="ui-btn-secondary ml-2 !px-3 !py-1.5 text-xs"
                          disabled={sendingId === r.id}
                          onClick={() => handleSendCredits(r.id)}
                        >
                          {sendingId === r.id ? 'Sending…' : 'Send credits email'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedEvent && !loading && results.length === 0 && (
        <div className="ui-card-quiet py-16 text-center text-sm font-medium text-slate-500">
          {query
            ? 'No attendees match your filter'
            : isHackathon
              ? 'No shortlisted attendees for this hackathon yet'
              : 'No attendees registered for this event'}
        </div>
      )}

      {!selectedEvent && (
        <div className="ui-card-quiet py-16 text-center text-sm font-medium text-slate-500">
          Select an event to view and check in attendees
        </div>
      )}
    </div>
  );
}

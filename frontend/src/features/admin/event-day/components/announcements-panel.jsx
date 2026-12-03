import { useState } from 'react';
import toast from 'react-hot-toast';
import { useAnnounce, useAnnouncements, useRemoveAnnouncement, useUpdateAnnouncement } from '../event-day-api';

const when = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const MAX = 1000;

/** Post updates attendees see on their My Event page within a minute. */
export default function AnnouncementsPanel({ eventId }) {
  const { data: list = [] } = useAnnouncements(eventId);
  const announce = useAnnounce();
  const update = useUpdateAnnouncement();
  const remove = useRemoveAnnouncement();
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);

  const post = async (e) => {
    e.preventDefault();
    try {
      await announce.mutateAsync({ eventId, data: { body, pinned } });
      setBody('');
      setPinned(false);
      toast.success('Posted. Attendees see it within a minute.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not post');
    }
  };
  const act = async (fn, msg) => {
    try { await fn(); toast.success(msg); } catch (err) { toast.error(err.response?.data?.message || 'Could not update'); }
  };

  return (
    <section className="ui-card p-4 sm:p-5">
      <h2 className="text-base font-semibold text-slate-900">Announcements</h2>
      <p className="text-xs text-slate-500">Shown at the top of every attendee&apos;s My Event page for this event. Pin the ones that should stay on top.</p>
      <form onSubmit={post} className="mt-3">
        <textarea className="ui-input h-24 text-sm" maxLength={MAX} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder="e.g. Teams are announced: find your team number on your My Event page and go to that table." aria-label="Announcement" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Pin to top
          </label>
          <span className="text-xs text-slate-400">{body.length}/{MAX}</span>
          <button type="submit" className="ui-btn-primary !py-1.5 text-sm" disabled={body.trim().length < 2 || announce.isPending}>Post</button>
        </div>
      </form>
      <ul className="mt-4 space-y-2">
        {list.map((n) => (
          <li key={n.id} className={`rounded-xl p-3 text-sm ring-1 ${n.pinned ? 'bg-amber-50/60 ring-amber-200' : 'bg-white ring-slate-200'}`}>
            <p className="whitespace-pre-line text-slate-800">{n.body}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>{n.pinned ? '📌 Pinned · ' : ''}{when(n.created_at)}{n.author_name ? ` · ${n.author_name}` : ''}{n.updated_at ? ' · edited' : ''}</span>
              <span className="flex gap-3 font-semibold">
                <button type="button" className="text-gdg-blue hover:underline"
                  onClick={() => act(() => update.mutateAsync({ id: n.id, data: { pinned: !n.pinned } }), n.pinned ? 'Unpinned' : 'Pinned')}>
                  {n.pinned ? 'Unpin' : 'Pin'}
                </button>
                <button type="button" className="text-rose-700 hover:underline"
                  onClick={() => { if (confirm('Take this announcement down? Attendees stop seeing it.')) act(() => remove.mutateAsync(n.id), 'Taken down'); }}>
                  Take down
                </button>
              </span>
            </div>
          </li>
        ))}
        {list.length === 0 && <li className="text-sm text-slate-500">Nothing posted yet.</li>}
      </ul>
    </section>
  );
}

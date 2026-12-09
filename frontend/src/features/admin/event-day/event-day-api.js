import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../../axios-instance';

export const eventDayApi = {
  agenda: (eventId) => api.get(`/admin/events/${eventId}/agenda`).then((r) => r.data),
  saveAgenda: (eventId, items) => api.put(`/admin/events/${eventId}/agenda`, { items }).then((r) => r.data),
  announcements: (eventId) => api.get(`/admin/events/${eventId}/announcements`).then((r) => r.data),
  announce: (eventId, data) => api.post(`/admin/events/${eventId}/announcements`, data).then((r) => r.data),
  updateAnnouncement: (id, data) => api.patch(`/admin/announcements/${id}`, data).then((r) => r.data),
  archiveAnnouncement: (id) => api.post(`/admin/announcements/${id}/archive`).then((r) => r.data),
  restoreAnnouncement: (id) => api.post(`/admin/announcements/${id}/restore`).then((r) => r.data),
};

export const useAgenda = (eventId) =>
  useQuery({ queryKey: ['event-day', 'agenda', eventId], queryFn: () => eventDayApi.agenda(eventId), enabled: !!eventId });

export const useAnnouncements = (eventId) =>
  useQuery({ queryKey: ['event-day', 'announcements', eventId], queryFn: () => eventDayApi.announcements(eventId), enabled: !!eventId });

function useEventDayMutation(fn) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['event-day'] }) });
}

export const useSaveAgenda = () => useEventDayMutation(({ eventId, items }) => eventDayApi.saveAgenda(eventId, items));
export const useAnnounce = () => useEventDayMutation(({ eventId, data }) => eventDayApi.announce(eventId, data));
export const useUpdateAnnouncement = () => useEventDayMutation(({ id, data }) => eventDayApi.updateAnnouncement(id, data));
export const useArchiveAnnouncement = () => useEventDayMutation((id) => eventDayApi.archiveAnnouncement(id));
export const useRestoreAnnouncement = () => useEventDayMutation((id) => eventDayApi.restoreAnnouncement(id));

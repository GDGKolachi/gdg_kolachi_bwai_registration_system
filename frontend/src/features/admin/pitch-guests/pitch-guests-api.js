import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../../axios-instance';

// One-off DevFest 2026 entrance list for buildathon pitch teams.
export const pitchGuestsApi = {
  list: () => api.get('/admin/pitch-guests').then((res) => res.data),
  arrive: (id) => api.post(`/admin/pitch-guests/${id}/arrive`).then((res) => res.data),
  undo: (id) => api.post(`/admin/pitch-guests/${id}/undo`).then((res) => res.data),
  replace: (text) => api.post('/admin/pitch-guests/replace', { text }).then((res) => res.data),
};

const KEY = ['pitch-guests'];

// Refetches every 10 s so every volunteer at the entrance sees the others' ticks.
export function usePitchGuests() {
  return useQuery({ queryKey: KEY, queryFn: pitchGuestsApi.list, refetchInterval: 10_000 });
}

function useGuestMutation(fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (res) => {
      if (res?.guest) {
        qc.setQueryData(KEY, (old) => old?.map((g) => (g.id === res.guest.id ? res.guest : g)));
      }
      qc.invalidateQueries({ queryKey: KEY });
    },
  });
}

export const useMarkArrived = () => useGuestMutation(pitchGuestsApi.arrive);
export const useUndoArrival = () => useGuestMutation(pitchGuestsApi.undo);
export const useReplaceGuests = () => useGuestMutation(pitchGuestsApi.replace);

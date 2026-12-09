import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../../axios-instance';

export const hiringApi = {
  events: () => api.get('/admin/hiring/events').then((res) => res.data),
  candidates: (eventId) => api.get(`/admin/hiring/events/${eventId}/candidates`).then((res) => res.data),
  // `review` holds decision and/or note; whichever is left out keeps its value.
  review: (candidateId, review) =>
    api.patch(`/admin/hiring/candidates/${candidateId}/review`, review).then((res) => res.data),
  // `points` is { questionId: { optionLabel: points } }, or null for the event's own scoring.
  setScoring: (eventId, points) =>
    api.patch(`/admin/hiring/events/${eventId}/scoring`, { points }).then((res) => res.data),
};

const sheetKey = (eventId) => ['hiring', 'candidates', eventId];

export function useHiringEvents() {
  return useQuery({ queryKey: ['hiring', 'events'], queryFn: hiringApi.events });
}

export function useHiringCandidates(eventId) {
  return useQuery({
    queryKey: sheetKey(eventId),
    queryFn: () => hiringApi.candidates(eventId),
    enabled: !!eventId,
  });
}

/**
 * Saves a decision or note. The sheet shows the change at once and puts the
 * old value back if the save fails, so marking a row never waits on the network.
 */
export function useReviewCandidate(eventId) {
  const qc = useQueryClient();
  const patch = (candidateId, changes) =>
    qc.setQueryData(sheetKey(eventId), (sheet) =>
      sheet && {
        ...sheet,
        candidates: sheet.candidates.map((c) => (c.id === candidateId ? { ...c, ...changes } : c)),
      });
  return useMutation({
    mutationFn: ({ candidateId, review }) => hiringApi.review(candidateId, review),
    onMutate: async ({ candidateId, review }) => {
      await qc.cancelQueries({ queryKey: sheetKey(eventId) });
      const before = qc.getQueryData(sheetKey(eventId))?.candidates.find((c) => c.id === candidateId);
      patch(candidateId, review);
      return { before };
    },
    onError: (_err, { candidateId }, ctx) => {
      if (ctx?.before) patch(candidateId, { decision: ctx.before.decision, note: ctx.before.note });
    },
    onSuccess: (saved, { candidateId }) =>
      patch(candidateId, { decision: saved.decision, note: saved.note, reviewed_at: saved.reviewed_at }),
  });
}

/** Scores and order both change with the points, so the sheet is read again. */
export function useSetScoring(eventId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (points) => hiringApi.setScoring(eventId, points),
    onSuccess: () => qc.invalidateQueries({ queryKey: sheetKey(eventId) }),
  });
}

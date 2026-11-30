import { useQuery } from '@tanstack/react-query';
import api from '../../../axios-instance';

export const assessmentsApi = {
  responses: (eventId) => api.get(`/admin/events/${eventId}/assessment-responses`).then((res) => res.data),
};

export function useAssessmentResponses(eventId) {
  return useQuery({
    queryKey: ['assessment-responses', eventId],
    queryFn: () => assessmentsApi.responses(eventId),
    enabled: !!eventId,
  });
}

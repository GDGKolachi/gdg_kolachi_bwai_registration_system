import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { qrActionsApi } from './qr-actions-api';

export function useEventQrActions(eventId) {
  return useQuery({
    queryKey: ['qr-actions', 'event', eventId],
    queryFn: () => qrActionsApi.listForEvent(eventId),
    enabled: !!eventId,
  });
}

export function useActiveQrActions() {
  return useQuery({
    queryKey: ['qr-actions', 'active'],
    queryFn: qrActionsApi.listActive,
    refetchInterval: 60_000,
  });
}

export function useQrAction(id) {
  return useQuery({
    queryKey: ['qr-actions', 'detail', id],
    queryFn: () => qrActionsApi.get(id),
    enabled: !!id,
  });
}

export function useQrActionScans(id) {
  return useQuery({
    queryKey: ['qr-actions', 'scans', id],
    queryFn: () => qrActionsApi.scans(id),
    enabled: !!id,
  });
}

export function useEventForms(eventId) {
  return useQuery({
    queryKey: ['qr-actions', 'forms', eventId],
    queryFn: () => qrActionsApi.eventForms(eventId),
    enabled: !!eventId,
  });
}

export function useFormResponses(actionId) {
  return useQuery({
    queryKey: ['qr-actions', 'responses', actionId],
    queryFn: () => qrActionsApi.responses(actionId),
    enabled: !!actionId,
    refetchInterval: 30_000,
  });
}

function useInvalidating(mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['qr-actions'] });
      // Voids and scans change what attendee profiles show.
      qc.invalidateQueries({ queryKey: ['attendees'] });
    },
  });
}

export const useCreateQrAction = () => useInvalidating(({ eventId, data }) => qrActionsApi.create(eventId, data));
export const useUpdateQrAction = () => useInvalidating(({ id, data }) => qrActionsApi.update(id, data));
export const useSetQrActionState = () => useInvalidating(({ id, state }) => qrActionsApi.setState(id, state));
export const useDeleteQrAction = () => useInvalidating((id) => qrActionsApi.remove(id));
export const useVoidScan = () => useInvalidating(({ entryId, reason }) => qrActionsApi.voidScan(entryId, reason));

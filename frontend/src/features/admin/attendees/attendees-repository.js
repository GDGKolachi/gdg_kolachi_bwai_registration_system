import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { attendeesApi } from './attendees-api';

export function useAttendeeDirectory(params) {
  return useQuery({
    queryKey: ['attendees', 'directory', params],
    queryFn: () => attendeesApi.directory(params),
    placeholderData: keepPreviousData,
  });
}

export function useAttendeeProfile(id) {
  return useQuery({
    queryKey: ['attendees', 'profile', id],
    queryFn: () => attendeesApi.profile(id),
    enabled: !!id,
  });
}

export function useProfileViews(id, enabled) {
  return useQuery({
    queryKey: ['attendees', 'views', id],
    queryFn: () => attendeesApi.views(id),
    enabled: !!id && enabled,
  });
}

export function useTalentPools(includeArchived = false) {
  return useQuery({
    queryKey: ['talent-pools', includeArchived],
    queryFn: () => attendeesApi.pools(includeArchived),
  });
}

export function usePoolMembers(poolId) {
  return useQuery({
    queryKey: ['talent-pools', 'members', poolId],
    queryFn: () => attendeesApi.poolMembers(poolId),
    enabled: !!poolId,
  });
}

function useInvalidating(mutationFn, keys) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => keys.forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  });
}

export const useAddNote = () =>
  useInvalidating(({ attendeeId, data }) => attendeesApi.addNote(attendeeId, data), [['attendees', 'profile']]);

export const useSetMembership = () =>
  useInvalidating(
    ({ poolId, attendeeId, data }) => attendeesApi.setMembership(poolId, attendeeId, data),
    [['attendees'], ['talent-pools']],
  );

export const useCreatePool = () => useInvalidating(attendeesApi.createPool, [['talent-pools']]);

export const useUpdatePool = () =>
  useInvalidating(({ id, data }) => attendeesApi.updatePool(id, data), [['talent-pools'], ['attendees']]);

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi } from './users-api';

export function useUsers() {
  return useQuery({ queryKey: ['admin-users'], queryFn: usersApi.getAll });
}

export function useUserActivity(id) {
  return useQuery({
    queryKey: ['admin-users', 'activity', id],
    queryFn: () => usersApi.activity(id),
    enabled: !!id,
  });
}

function useInvalidating(mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });
}

export const useCreateUser = () => useInvalidating(usersApi.create);
export const useUpdateUser = () => useInvalidating(({ id, data }) => usersApi.update(id, data));
export const useDeleteUser = () => useInvalidating(usersApi.delete);

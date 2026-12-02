import { useQuery } from '@tanstack/react-query';
import { myEventApi, rememberedToken } from './my-event-api';

/**
 * The events this device's attendee already has, from the My Event link
 * remembered on it. Lets public pages say "you're registered" instead of
 * offering the form again. Empty when no link was opened on this device.
 */
export function useMyRegistrations() {
  const token = rememberedToken();
  const { data } = useQuery({
    queryKey: ['my-event', token],
    queryFn: () => myEventApi.get(token),
    enabled: !!token,
    retry: false,
    staleTime: 60_000,
  });
  const byEvent = new Map((data?.events ?? []).map((e) => [e.event.id, e]));
  return {
    token: data ? token : '',
    name: data?.attendee?.name ?? '',
    entryFor: (eventId) => byEvent.get(eventId) ?? null,
  };
}

/** Where "My Event" should go: the remembered personal page, or the ask-for-a-link page. */
export const myEventPath = (token) => (token ? `/me/${token}` : '/me');

/** The attendee reading about themselves: softer than the organizer's outcome labels. */
export const OUTCOME_TEXT = {
  attended: 'Attended',
  upcoming: 'You have a seat',
  applied: 'Application received',
  no_show: 'Missed',
  spot_released: 'Spot released',
  waitlisted: 'Not selected',
  not_selected: 'Not selected',
};

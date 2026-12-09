import { ForbiddenException } from '@nestjs/common';

interface Scoped {
  event_ids?: string[] | null;
}

/** True when the account may work on this event (no scope means every event). */
export function canWorkOnEvent(
  user: Scoped | undefined,
  eventId: string | null | undefined,
): boolean {
  const scope = user?.event_ids;
  if (!scope || scope.length === 0) return true;
  return !!eventId && scope.includes(eventId);
}

/** Refuses check-in and scanning outside the events an account is limited to. */
export function assertEventAccess(
  user: Scoped | undefined,
  eventId: string | null | undefined,
): void {
  if (!canWorkOnEvent(user, eventId)) {
    throw new ForbiddenException(
      'Your account is limited to other events. Ask a Super Admin to add this one.',
    );
  }
}

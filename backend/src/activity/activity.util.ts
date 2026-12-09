import {
  ACTIVITY_RESULTS,
  ACTOR_TYPES,
  ActivityKind,
  ActivityResult,
  ActivitySource,
  ActorType,
} from './activity.constants';

export interface ActivityInput {
  kind: ActivityKind;
  actorType: ActorType;
  source: ActivitySource;
  /** Admin id when actorType is 'admin'. */
  actorId?: string | null;
  result?: ActivityResult;
  reason?: string | null;
  metadata?: Record<string, unknown>;
  occurredAt?: Date;
  /** QR action this entry is a scan of, and the action version in force. */
  actionId?: string | null;
  actionVersion?: number | null;
  /** The entry this one cancels (a voided scan). */
  reversesId?: string | null;
  /** Unique; a second insert with the same key is ignored. */
  dedupeKey?: string | null;
}

/** An entry about one attendee, with or without a registration (exception requests have none). */
export interface AttendeeActivity extends ActivityInput {
  attendeeId: string;
  eventId?: string | null;
  registrationId?: string | null;
}

export interface SqlStatement {
  sql: string;
  params: unknown[];
}

const COLUMNS = `(attendee_id, event_id, registration_id, kind, result, reason,
  actor_type, actor_id, source, metadata, occurred_at,
  action_id, action_version, reverses_id, dedupe_key)`;

function common(input: ActivityInput): unknown[] {
  const result = input.result ?? 'accepted';
  if (!ACTIVITY_RESULTS.includes(result)) {
    throw new Error(`Unknown activity result "${result}"`);
  }
  if (!ACTOR_TYPES.includes(input.actorType)) {
    throw new Error(`Unknown actor type "${input.actorType}"`);
  }
  return [
    input.kind,
    result,
    input.reason ?? null,
    input.actorType,
    input.actorId ?? null,
    input.source,
    JSON.stringify(input.metadata ?? {}),
    input.occurredAt ?? new Date(),
    input.actionId ?? null,
    input.actionVersion ?? null,
    input.reversesId ?? null,
    input.dedupeKey ?? null,
  ];
}

/** INSERT for an entry whose attendee is already known. */
export function insertForAttendee(entry: AttendeeActivity): SqlStatement {
  return {
    sql: `INSERT INTO activity_log ${COLUMNS}
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11,
                  $12, $13, $14, $15)
          ON CONFLICT (dedupe_key) DO NOTHING
          RETURNING id`,
    params: [
      entry.attendeeId,
      entry.eventId ?? null,
      entry.registrationId ?? null,
      ...common(entry),
    ],
  };
}

/**
 * INSERT ... SELECT that resolves attendee and event from each registration,
 * so call sites that only hold registration ids need no extra lookup. Unknown
 * ids are skipped by the join rather than failing the statement.
 */
export function insertForRegistrations(
  registrationIds: string[],
  input: ActivityInput,
): SqlStatement {
  return {
    sql: `INSERT INTO activity_log ${COLUMNS}
          SELECT r.attendee_id, r.event_id, r.id, $2, $3, $4, $5, $6, $7, $8::jsonb, $9,
                 $10, $11, $12, $13
            FROM registrations r
           WHERE r.id = ANY($1::uuid[])
          ON CONFLICT (dedupe_key) DO NOTHING
          RETURNING id`,
    params: [registrationIds, ...common(input)],
  };
}

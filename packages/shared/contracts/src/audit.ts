// What an audit entry holds when a service records one of its own actions (docs/tasks/05-audit/TASK.md
// §3, D-486 rules 2 to 4): the `<service>.audit.recorded` event that the service writes in the
// transaction of the change, and the list of the actions it audits, each with the fields whose
// value may be shown. Every other changed field is only named, with a mark that it is hidden.
import {
  array,
  boolean,
  discriminatedUnion,
  enum as enumOf,
  literal,
  null as nullValue,
  number,
  strictObject,
  string,
  union,
  type output,
} from 'zod';

import { APPS } from './constants/apps.ts';
import { SCOPE_TYPES } from './constants/scope-types.ts';
import { SERVICES, type Service } from './constants/services.ts';
import { defineEvent, isForbiddenDataKey, type EventContract } from './event.ts';

/** The version of the data of every `<service>.audit.recorded` event. */
export const AUDIT_RECORDED_VERSION = 1;

/** What came of an audited action: it was done, or it was refused (a 403, SR-076). */
export const AUDIT_RESULTS = ['succeeded', 'denied'] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];

/** At most this many changed fields in one entry. */
export const AUDIT_CHANGES_MAX = 100;

/** A shown value is text of at most this many characters, a number, true, false or null. */
export const AUDIT_VALUE_MAX_LENGTH = 200;

// `<thing>.<pastTense>`, like `product.priceChanged`; the id of the action has the service before it.
const ACTION_NAME = /^[a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/;
const FIELD_NAME = /^[a-z][A-Za-z0-9]*$/;

// A value of a wrong type fails every option, and the union gives its own message; only the
// length of a text is told by its option.
const auditValueSchema = union(
  [
    string().max(
      AUDIT_VALUE_MAX_LENGTH,
      `A shown value must be at most ${String(AUDIT_VALUE_MAX_LENGTH)} characters.`,
    ),
    number(),
    boolean(),
    nullValue(),
  ],
  'A shown value must be text, a number, true, false or null.',
);

export type AuditValue = output<typeof auditValueSchema>;

const fieldSchema = string('field is required.')
  .min(1, 'field must not be empty.')
  .max(64, 'field must be at most 64 characters.');

/** One changed field: with its value before and after when it is on the action's list, else only its name. */
export const auditChangeSchema = discriminatedUnion(
  'shown',
  [
    strictObject(
      {
        field: fieldSchema,
        shown: literal(true),
        before: auditValueSchema,
        after: auditValueSchema,
      },
      'A shown change is { field, shown, before, after } and nothing else.',
    ),
    strictObject(
      {
        field: fieldSchema,
        shown: literal(false),
      },
      'A hidden change is { field, shown } and nothing else.',
    ),
  ],
  'A change must be shown (true) or hidden (false).',
);

export type AuditChange = output<typeof auditChangeSchema>;

const idSchema = (name: string) =>
  string(`${name} is required.`)
    .min(1, `${name} must not be empty.`)
    .max(64, `${name} must be at most 64 characters.`);

/** Who did it: the account, its person, the role whose grant allowed it, the app and the session. */
export const auditActorSchema = strictObject(
  {
    accountId: idSchema('actor.accountId'),
    personId: idSchema('actor.personId'),
    role: idSchema('actor.role'),
    app: enumOf(APPS, 'actor.app must be an app of the list.'),
    sessionId: idSchema('actor.sessionId'),
  },
  'actor must be { accountId, personId, role, app, sessionId }.',
);

export type AuditActor = output<typeof auditActorSchema>;

const auditScopeSchema = strictObject(
  {
    type: enumOf(SCOPE_TYPES, 'scope.type must be a scope type.'),
    id: idSchema('scope.id').optional(),
  },
  'scope must be { type, id }.',
);

function auditData(actionIds: readonly [string, ...string[]]) {
  return {
    action: enumOf(actionIds, 'action must be an audited action of this service.'),
    /** `null` for a job of the system. */
    actor: auditActorSchema.nullable(),
    target: strictObject(
      { type: idSchema('target.type'), id: idSchema('target.id') },
      'target must be { type, id }.',
    ),
    /** The scope of the grant that allowed it; `null` when no grant was needed. */
    scope: auditScopeSchema.nullable(),
    changes: array(auditChangeSchema, 'changes must be a list.').max(
      AUDIT_CHANGES_MAX,
      `changes must have at most ${String(AUDIT_CHANGES_MAX)} fields.`,
    ),
    reason: string('reason must be text.')
      .min(1, 'reason must not be empty.')
      .max(500, 'reason must be at most 500 characters.')
      .nullable(),
    result: enumOf(AUDIT_RESULTS, 'result must be succeeded or denied.'),
    ip: string('ip must be text.')
      .min(1, 'ip must not be empty.')
      .max(64, 'ip must be at most 64 characters.')
      .nullable(),
    browser: string('browser must be text.')
      .min(1, 'browser must not be empty.')
      .max(512, 'browser must be at most 512 characters.')
      .nullable(),
    requestId: idSchema('requestId').nullable(),
  };
}

type AuditData = ReturnType<typeof auditData>;

/** `<service>.audit.recorded`: one audit entry of the service. */
export type AuditRecordedEvent<S extends Service> = EventContract<
  `${S}.audit.recorded`,
  typeof AUDIT_RECORDED_VERSION,
  AuditData
>;

export interface AuditAction {
  /** `<service>.<thing>.<pastTense>`, like `catalog.product.priceChanged`. */
  readonly id: string;
  readonly description: string;
  /** The fields whose value before and after may be shown; every other one is hidden. */
  readonly shown: ReadonlySet<string>;
}

export interface AuditActionDefinition {
  description: string;
  shown: readonly string[];
}

export interface AuditActions<S extends Service> {
  readonly service: S;
  /** Its event; it refuses an action of another list and a value of a field that is not shown. */
  readonly event: AuditRecordedEvent<S>;
  /** By id. */
  readonly actions: ReadonlyMap<string, AuditAction>;
}

/**
 * The actions that a service audits, each with the fields it may show (D-486 rule 4), and so its
 * `<service>.audit.recorded` event. A name is `<thing>.<pastTense>`; a shown field is a plain name,
 * never one of the names that never go in an event.
 */
export function defineAuditActions<S extends Service>(
  service: S,
  definitions: Readonly<Record<string, AuditActionDefinition>>,
): AuditActions<S> {
  if (!(SERVICES as readonly string[]).includes(service)) {
    throw new RangeError(`${service} is not a service of the list.`);
  }
  const actions = new Map<string, AuditAction>();
  for (const [name, definition] of Object.entries(definitions)) {
    if (!ACTION_NAME.test(name)) {
      throw new RangeError(`The audited action ${name} of ${service} is not <thing>.<pastTense>.`);
    }
    const id = `${service}.${name}`;
    if (definition.description.trim() === '') {
      throw new RangeError(`The audited action ${id} has no description.`);
    }
    const shown = new Set<string>();
    for (const field of definition.shown) {
      if (!FIELD_NAME.test(field)) {
        throw new RangeError(`The shown field ${field} of ${id} is not a plain name.`);
      }
      if (isForbiddenDataKey(field)) {
        throw new RangeError(
          `The shown field ${field} of ${id} is a secret, a code or personal data: it is never shown.`,
        );
      }
      if (shown.has(field)) {
        throw new RangeError(`The shown field ${field} of ${id} is on the list twice.`);
      }
      shown.add(field);
    }
    actions.set(id, Object.freeze({ id, description: definition.description, shown }));
  }
  const ids = [...actions.keys()];
  const [first, ...rest] = ids;
  if (first === undefined) {
    throw new RangeError(`${service} has no audited action.`);
  }

  const contract = defineEvent({
    type: `${service}.audit.recorded`,
    version: AUDIT_RECORDED_VERSION,
    data: auditData([first, ...rest]),
    description: `An action of ${service} that audit keeps (SR-076).`,
  });
  const schema = contract.schema.superRefine((event, context) => {
    const action = actions.get(event.data.action);
    // Stryker disable next-line ConditionalExpression: the enum of the data has refused it first.
    if (action === undefined) return;
    const fields = new Set<string>();
    event.data.changes.forEach((change, index) => {
      if (fields.has(change.field)) {
        context.addIssue({
          code: 'custom',
          path: ['data', 'changes', index, 'field'],
          message: `The field ${change.field} is in the changes twice.`,
        });
      }
      fields.add(change.field);
      if (change.shown && !action.shown.has(change.field)) {
        context.addIssue({
          code: 'custom',
          path: ['data', 'changes', index],
          message: `The value of ${change.field} is not shown by ${action.id}: the field goes hidden.`,
        });
      }
    });
  });

  return Object.freeze({
    service,
    event: Object.freeze({ ...contract, schema }),
    actions,
  });
}

// One JSON text for a value, with the keys of every object in order, so two equal values compare equal.
function canonical(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(
          // Stryker disable next-line EqualityOperator: two keys of one object are never equal, and both sides of a compare use the same order
          Object.entries(inner).sort(([left], [right]) => (left < right ? -1 : 1)),
        )
      : inner,
  );
}

// `null` is a field that is not there: the caller has made a missing one `null`.
function shownValue(action: AuditAction, field: string, value: unknown): AuditValue {
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'boolean') return value;
  // Stryker disable next-line ConditionalExpression: Number.isFinite is false for anything but a number, so the typeof is there for the types
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.length <= AUDIT_VALUE_MAX_LENGTH) return value;
  throw new RangeError(
    `The shown field ${field} of ${action.id} is not short text, a number, true or false: show a plain value.`,
  );
}

/**
 * The changed fields of a thing, for its audit entry (D-486 rule 4): a field on the action's list
 * with its value before and after, every other one only by name. `null` is a thing that did not
 * exist before, or no longer exists after. A field that is the same on both sides is not there.
 */
export function auditChanges(
  action: AuditAction,
  before: Readonly<Record<string, unknown>> | null,
  after: Readonly<Record<string, unknown>> | null,
): AuditChange[] {
  const fields = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  const changes: AuditChange[] = [];
  for (const field of fields) {
    const was = before?.[field] ?? null;
    const is = after?.[field] ?? null;
    if (canonical(was) === canonical(is)) continue;
    changes.push(
      action.shown.has(field)
        ? {
            field,
            shown: true,
            before: shownValue(action, field, was),
            after: shownValue(action, field, is),
          }
        : { field, shown: false },
    );
  }
  return changes;
}

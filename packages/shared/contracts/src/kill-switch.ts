import { SERVICES, type Service } from './constants/services.ts';

/** A switch's name on Master's page, at most. */
export const KILL_SWITCH_TITLE_MAX = 40;
/** What the users see while it is on (docs/DESIGN.md DS-6.7), at most. */
export const KILL_SWITCH_MESSAGE_MAX = 120;
/** What it stops, for the owner, at most. */
export const KILL_SWITCH_DESCRIPTION_MAX = 200;

export interface KillSwitchDefinition {
  /** `<service>.<name>`: the owner service, then the flow it stops, like `media.uploads`. */
  key: `${Service}.${string}`;
  /** The switch's name on Master's page, like "Uploads". */
  title: string;
  /** The server's own words while it is on, like "Uploads are paused right now." (DS-6.7). */
  message: string;
  /** What it stops, for the owner. */
  description: string;
  /** The 503 that the stopped flow answers: `<SERVICE>_<NAME>_PAUSED`, one of the service's errors. */
  code: string;
}

export interface KillSwitch {
  readonly key: `${Service}.${string}`;
  /** The owner service: its database holds the switch (docs/ARCHITECTURE.md §2.4 rule 7). */
  readonly service: Service;
  readonly title: string;
  readonly message: string;
  readonly description: string;
  readonly code: string;
}

const KEY_FORMAT = new RegExp(`^(${SERVICES.join('|')})\\.[a-z][A-Za-z0-9]*$`);
const CODE_FORMAT = /^[A-Z][A-Z0-9_]*_PAUSED$/;

function text(key: string, name: string, value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed === '' || trimmed !== value || value.length > max) {
    throw new RangeError(
      `The ${name} of the kill switch ${key} is 1 to ${String(max)} characters, with no space at its ends.`,
    );
  }
  return value;
}

/**
 * A kill switch (SR-009, D-521): a flow that the owner stops at once, with no deploy. The owner
 * service keeps it in its `settings` and checks it before the flow; Master turns it on and off.
 */
export function defineKillSwitch(definition: KillSwitchDefinition): KillSwitch {
  const { key } = definition;
  if (!KEY_FORMAT.test(key)) {
    throw new RangeError(`The kill switch ${key} is not <service>.<name>, in camelCase.`);
  }
  const service = key.slice(0, key.indexOf('.')) as Service;
  if (
    !CODE_FORMAT.test(definition.code) ||
    !definition.code.startsWith(`${service.toUpperCase()}_`)
  ) {
    throw new RangeError(
      `The code of the kill switch ${key} is not ${service.toUpperCase()}_<NAME>_PAUSED.`,
    );
  }
  return Object.freeze({
    key,
    service,
    title: text(key, 'title', definition.title, KILL_SWITCH_TITLE_MAX),
    message: text(key, 'message', definition.message, KILL_SWITCH_MESSAGE_MAX),
    description: text(key, 'description', definition.description, KILL_SWITCH_DESCRIPTION_MAX),
    code: definition.code,
  });
}

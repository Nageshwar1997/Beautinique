import type { input, output, ZodNumber, ZodType } from 'zod';

import { SERVICES, type Service } from './constants/services.ts';
import type { PermissionDefinition } from './permission.ts';

/** What a setting's number counts, for Master's page (D-522): `bytes` is shown in MB. */
export const SETTING_UNITS = ['count', 'minutes', 'days', 'percent', 'bytes', 'other'] as const;
export type SettingUnit = (typeof SETTING_UNITS)[number];

/** A setting's name on Master's page, at most. */
export const SETTING_TITLE_MAX = 60;
/** The group it is shown in, like "Sign-in lock", at most. */
export const SETTING_GROUP_MAX = 40;
/** What it does, for the owner, at most. */
export const SETTING_DESCRIPTION_MAX = 200;

export interface SettingDefinition<S extends ZodType> {
  /** `<service>.<name>`, with more names after a dot, like `gateway.rateLimit.signIn.perIp`. */
  key: `${Service}.${string}`;
  /** Its name on Master's page, like "Wrong passwords from one network". */
  title: string;
  /** The group it is shown in on Master's page, like "Sign-in lock". */
  group: string;
  /** What its number counts; `other` for a value that is not one number. */
  unit: SettingUnit;
  /** The shape of the value. */
  schema: S;
  /** What the value is until the owner changes it. It must pass `schema`. */
  defaultValue: input<S>;
  description: string;
  /**
   * The permission that changes it from Master, with a fresh code (D-522): one of its own service.
   * Left out, the setting changes only with a release (the gateway's, which has no database).
   */
  change?: PermissionDefinition;
}

/** The lowest and the highest value of a setting that Master changes. */
export interface SettingBounds {
  readonly min: number;
  readonly max: number;
}

export interface Setting<S extends ZodType> {
  readonly key: `${Service}.${string}`;
  /** The owner service: its database keeps the setting (docs/ARCHITECTURE.md §2.4 rule 7). */
  readonly service: Service;
  readonly title: string;
  readonly group: string;
  readonly unit: SettingUnit;
  readonly schema: S;
  readonly defaultValue: output<S>;
  readonly description: string;
  /** The permission that changes it from Master; `null` for one that changes only with a release. */
  readonly change: PermissionDefinition | null;
  /** The whole numbers a setting that Master changes takes; `null` for one that changes with a release. */
  readonly bounds: SettingBounds | null;
}

const KEY_FORMAT = new RegExp(`^(${SERVICES.join('|')})(\\.[a-z][A-Za-z0-9]*)+$`);

function text(key: string, name: string, value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed === '' || trimmed !== value || value.length > max) {
    throw new RangeError(
      `The ${name} of the setting ${key} is 1 to ${String(max)} characters, with no space at its ends.`,
    );
  }
  return value;
}

/** The number formats of a whole number (zod's `int()` is `safeint`). */
const WHOLE_FORMATS: ReadonlySet<unknown> = new Set(['safeint', 'int32', 'uint32']);

/** A schema of a whole number: its format tells, and no text or big number has one of these. */
function isWhole(schema: ZodType): schema is ZodNumber {
  return WHOLE_FORMATS.has((schema as Partial<Record<'format', unknown>>).format);
}

/**
 * The numbers a setting that Master changes takes: it is a whole number with a lowest and a highest
 * value told in its schema (D-522), so the page shows them and the owner cannot type a wild one.
 * A whole number's format gives it both ends, the safe integers' own when the schema tells none.
 */
function boundsOf(key: string, schema: ZodType): SettingBounds {
  if (isWhole(schema)) {
    const min = schema.minValue ?? Number.MIN_SAFE_INTEGER;
    const max = schema.maxValue ?? Number.MAX_SAFE_INTEGER;
    if (min > Number.MIN_SAFE_INTEGER && max < Number.MAX_SAFE_INTEGER) {
      return Object.freeze({ min, max });
    }
  }
  throw new RangeError(
    `The setting ${key} is changed from Master, so it is a whole number with a min and a max.`,
  );
}

/** The key of a setting, the shape of its value, what it is at the start, and who changes it. */
export function defineSetting<S extends ZodType>(setting: SettingDefinition<S>): Setting<S> {
  const { key } = setting;
  if (!KEY_FORMAT.test(key)) {
    throw new RangeError(`The settings key ${key} is not <service>.<name>, in camelCase.`);
  }
  const service = key.slice(0, key.indexOf('.')) as Service;
  const parsed = setting.schema.safeParse(setting.defaultValue);
  if (!parsed.success) {
    throw new RangeError(`The default value of ${key} does not pass its own schema.`);
  }
  // `null` sends a setting back to its default (D-522), so no value of a setting is ever `null`.
  if (setting.schema.safeParse(null).success) {
    throw new RangeError(`The setting ${key} takes null, which means "back to the default".`);
  }
  const change = setting.change ?? null;
  if (change !== null && !change.name.startsWith(`${service}.`)) {
    throw new RangeError(`The setting ${key} is changed by a permission of ${service} only.`);
  }
  // Every change of a setting asks for a fresh code (docs/tasks/20-app-master/TASK.md §3 rule 6).
  if (change !== null && !change.stepUp) {
    throw new RangeError(`The permission that changes ${key} asks for a fresh code.`);
  }
  return Object.freeze({
    key,
    service,
    title: text(key, 'title', setting.title, SETTING_TITLE_MAX),
    group: text(key, 'group', setting.group, SETTING_GROUP_MAX),
    unit: setting.unit,
    schema: setting.schema,
    defaultValue: parsed.data,
    description: text(key, 'description', setting.description, SETTING_DESCRIPTION_MAX),
    change,
    bounds: change === null ? null : boundsOf(key, setting.schema),
  });
}

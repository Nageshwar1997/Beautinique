import type { SettingUnit } from '@beautinique/shared-contracts';

// How the Settings page writes a setting's number with its unit, and the unit its field takes
// (D-522): the bytes of a day limit are typed in MB, the rest as they are kept.

const NUMBER = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const MB = 1024 * 1024;
const GB = 1024 * MB;

/** "10", "15 minutes", "1 day", "80%", "100 MB" or "1 GB": a value as the page shows it. */
export function valueWords(unit: SettingUnit, value: number): string {
  const number = NUMBER.format(value);
  switch (unit) {
    case 'minutes':
      return value === 1 ? '1 minute' : `${number} minutes`;
    case 'days':
      return value === 1 ? '1 day' : `${number} days`;
    case 'percent':
      return `${number}%`;
    case 'bytes':
      return value % GB === 0
        ? `${NUMBER.format(value / GB)} GB`
        : `${NUMBER.format(value / MB)} MB`;
    case 'count':
    case 'other':
      return number;
  }
}

/** What one step of the field is worth: a field of bytes takes MB. */
export function scaleOf(unit: SettingUnit): number {
  return unit === 'bytes' ? MB : 1;
}

/** The field's bounds, in its own unit: whole steps inside the setting's own. */
export function fieldBounds(setting: { unit: SettingUnit; min: number; max: number }) {
  const scale = scaleOf(setting.unit);
  return { min: Math.ceil(setting.min / scale), max: Math.floor(setting.max / scale) };
}

/** Only the digits of what is typed or pasted: a letter, a sign or a dot never reaches the field. */
export function digitsOf(text: string): string {
  return text.replace(/\D/g, '');
}

/** The field's bounds in words, like "from 1 to 1,440": the hint and the error say the same. */
export function rangeWords(setting: { unit: SettingUnit; min: number; max: number }): string {
  const { min, max } = fieldBounds(setting);
  return `from ${NUMBER.format(min)} to ${NUMBER.format(max)}`;
}

/** The field's hint, like "A whole number of minutes, from 1 to 1,440." */
export function fieldHint(setting: { unit: SettingUnit; min: number; max: number }): string {
  const range = rangeWords(setting);
  switch (setting.unit) {
    case 'minutes':
      return `A whole number of minutes, ${range}.`;
    case 'days':
      return `A whole number of days, ${range}.`;
    case 'percent':
      return `A whole percent, ${range}.`;
    case 'bytes':
      return `A whole number of MB, ${range}.`;
    case 'count':
    case 'other':
      return `A whole number, ${range}.`;
  }
}

/** The field's first text: the value now, in the field's unit. */
export function fieldText(unit: SettingUnit, value: number): string {
  return String(Math.round(value / scaleOf(unit)));
}

/** In the order they first come, each group with its items (one pass). */
export function groupsOf<T extends { group: string }>(items: readonly T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const list = groups.get(item.group);
    if (list === undefined) groups.set(item.group, [item]);
    else list.push(item);
  }
  return [...groups];
}

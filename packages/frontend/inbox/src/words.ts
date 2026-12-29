import type { BadgeTone } from '@beautinique/frontend-components';

import type { InboxItem } from './client.ts';

export type Severity = NonNullable<InboxItem['alert']>['severity'];

/** The colour goes with the words, never alone (DS-7.3). */
export const SEVERITY_TONES: Readonly<Record<Severity, BadgeTone>> = Object.freeze({
  1: 'error',
  2: 'warning',
  3: 'info',
});

/** What an item is about that can be put right: an alert, or a place (D-549). */
export function trouble(item: InboxItem): { resolvedAt: string | null } | null {
  return item.alert ?? item.place ?? null;
}

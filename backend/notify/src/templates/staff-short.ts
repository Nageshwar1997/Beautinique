import {
  HUB_STAFF_ROLES,
  STAFF_ROLE_LABELS,
  WAREHOUSE_STAFF_ROLES,
  type StaffRole,
  type StaffSite,
} from '@beautinique/shared-contracts';
import { enum as enumOf, int, strictObject, string, type ZodType } from 'zod';

import { html } from './html.ts';
import { appPhrase, APP_NAMES, defineTemplate, layout } from './template.ts';

/** How many places one email names; the rest are a count. */
export const STAFF_SHORT_NAMES_MAX = 20;

const NAME_MAX = 120;

/** The roles of both staff lists, in the order of the lists. */
const STAFF_ROLES: readonly StaffRole[] = [...HUB_STAFF_ROLES, ...WAREHOUSE_STAFF_ROLES];

/** An inbox item's values: the place, and for each role it lacks how many it has of how many. */
export type StaffShortItemParams = { site: StaffSite; name: string } & Partial<
  Record<StaffRole, string>
>;

const ofRole = string()
  .regex(/^\d{1,3}\/\d{1,3}$/)
  .optional();

export const staffShortItemSchema: ZodType<Readonly<Record<string, string | number>>> =
  strictObject({
    site: enumOf(['hub', 'warehouse']),
    name: string().min(1).max(NAME_MAX),
    ...(Object.fromEntries(STAFF_ROLES.map((role) => [role, ofRole])) as Record<
      StaffRole,
      typeof ofRole
    >),
  }) as unknown as ZodType<Readonly<Record<string, string | number>>>;

/** What a place lacks, as its page says it: "Delivery Partner 1/2". */
export const shortLine = (params: Readonly<Record<string, string | number>>): string =>
  STAFF_ROLES.flatMap((role) =>
    params[role] === undefined ? [] : [`${STAFF_ROLE_LABELS[role]} ${String(params[role])}`],
  ).join(', ');

/** What may be done, true for each person who reads it (D-022): the place goes on, and who decides. */
export const STAFF_SHORT_NEXT: Readonly<Record<StaffSite, string>> = Object.freeze({
  hub: 'The hub stays on. Its Admin can add the staff, or turn the sub-district off.',
  warehouse: 'The warehouse stays on. Its Super Admin can add the staff, or turn the district off.',
});

export interface StaffShortParams {
  app: 'admin' | 'super-admin';
  /** The places' names, one a line. */
  places: string;
  /** How many more there are than the names. */
  more: number;
}

export const staffShortParamsSchema = strictObject({
  app: enumOf(['admin', 'super-admin']),
  places: string()
    .min(1)
    .max(STAFF_SHORT_NAMES_MAX * (NAME_MAX + 1)),
  more: int().min(0),
});

const BREAK = /[\r\n\t]+/g;
// What no email has (D-419), in a name that someone typed: the email goes without it.
const LINKISH = /:\/\/|www\.|<a(?=[\s>])|href\s*=/gi;

/** A place's name as an email says it: on one line, and with nothing like a link in it. */
export const emailNameOf = (name: string): string => {
  const plain = name.replace(BREAK, ' ').replace(LINKISH, ' ').trim();
  return plain === '' ? 'A place' : plain;
};

/** The values of one person's email about these places, in the order given. */
export function staffShortParamsOf(
  app: StaffShortParams['app'],
  names: readonly string[],
): StaffShortParams {
  const shown = names.slice(0, STAFF_SHORT_NAMES_MAX).map(emailNameOf);
  return { app, places: shown.join('\n'), more: names.length - shown.length };
}

/**
 * Hubs and main warehouses short of staff, by email (D-022, D-549 rule 2): one email for a person,
 * with the names of all their places. No link and nobody of a roster: the person opens the app (D-419).
 */
export const staffShortEmailTemplate = defineTemplate<StaffShortParams>({
  name: 'staffShort',
  version: 1,
  render({ app, places, more }) {
    const names = places.split('\n');
    const count = names.length + more;
    const only = count === 1 ? names[0] : undefined;
    const news =
      only === undefined
        ? `${String(count)} places are short of staff`
        : `${only} is short of staff`;
    const rest = more === 0 ? [] : [`And ${String(more)} more.`];
    const next =
      only === undefined
        ? 'They stay on. Add the staff, or turn a place off.'
        : 'It stays on. Add the staff, or turn it off.';
    const list = only === undefined ? [...names.map((name) => `- ${name}`), ...rest, ''] : [];
    const text = [
      APP_NAMES[app],
      '',
      `${news}.`,
      '',
      ...list,
      next,
      '',
      `Open ${appPhrase(app)} to see what is missing.`,
      '',
      `This email is from ${appPhrase(app)}. To go on, open the app.`,
    ].join('\n');
    const body = html`<p style="margin:0 0 12px;font-size:16px;font-weight:bold;">${news}.</p>
      ${
        only === undefined
          ? [...names, ...rest].map(
              (line) => html`<p style="margin:0 0 6px;font-size:14px;">${line}</p>`,
            )
          : []
      }
      <p style="margin:12px 0 16px;font-size:14px;color:#6b605c;">${next}</p>
      <p style="margin:0;font-size:14px;">Open ${appPhrase(app)} to see what is missing.</p>`;
    return { subject: news, text, html: layout(app, body) };
  },
});

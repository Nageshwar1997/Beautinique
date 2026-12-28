import { dayWords } from '@beautinique/frontend-areas';
import { Badge, Link } from '@beautinique/frontend-components';
import { ROLE_NAMES } from '@beautinique/frontend-staff';
import { formatDate } from '@beautinique/shared-clock';
import type { RouteOutput } from '@beautinique/shared-contracts';
import type { UseQueryResult } from '@tanstack/react-query';

import type { SuperAdminClient } from './client.ts';

/** Who answers for a place now, as its page's list has them (D-547 rule 3). */
type Person = RouteOutput<SuperAdminClient['districtStaff']['route']>['admins'][number];

export const NO_ONE = Object.freeze({
  superAdmin: `No ${ROLE_NAMES.superAdmin}`,
  admin: `No ${ROLE_NAMES.admin}`,
});

export interface PlaceStaffProps {
  role: keyof typeof NO_ONE;
  /** The place, for the name of its link. */
  place: string;
  /** What read the people of every place of the list. */
  page: Pick<UseQueryResult, 'isPending'>;
  /** Those of this place; `undefined` while nothing of the list is known. */
  people: readonly Person[] | undefined;
  /** Whether the place takes orders, or could: then nobody there is a warning. */
  isOn: boolean;
  /** The invite form with this place chosen, for whoever may give the role there. */
  inviteHref: string | null;
}

/** Who answers for a place and since when, or that nobody does (D-547 rule 3). */
export function PlaceStaff({ role, place, page, people, isOn, inviteHref }: PlaceStaffProps) {
  if (people === undefined) {
    return (
      <span className="text-foreground-muted">{page.isPending ? 'Loading' : 'Not known'}</span>
    );
  }
  if (people.length === 0) {
    return (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge tone={isOn ? 'warning' : 'neutral'} dot>
          {NO_ONE[role]}
        </Badge>
        {inviteHref === null ? null : (
          <Link href={inviteHref} aria-label={`Invite: ${ROLE_NAMES[role]} of ${place}`}>
            Invite
          </Link>
        )}
      </span>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {people.map((person) => (
        <li key={`${person.since} ${person.name ?? ''}`} className="flex flex-col gap-0.5">
          <span className="font-medium wrap-break-word">{person.name ?? 'No name yet'}</span>
          <span className="text-sm text-foreground-muted">
            Since {formatDate(new Date(person.since))}
          </span>
          {person.endsSoon ? (
            <Badge tone="warning" dot className="self-start">
              Ends {dayWords(person.lastDay)}
            </Badge>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The people of a list by the code of their place. */
export const byPlace = (
  people: readonly Person[] | undefined,
): Map<number, Person[]> | undefined =>
  people === undefined ? undefined : Map.groupBy(people, ({ placeCode }) => placeCode);

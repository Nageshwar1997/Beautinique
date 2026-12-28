import { Choices } from '@beautinique/frontend-app-shell';
import { IconButton } from '@beautinique/frontend-components';
import { RefreshIcon } from '@beautinique/frontend-icons';
import { isSubRoleId, STAFF_ACCOUNT_ROLES } from '@beautinique/shared-contracts';
import { useIsFetching, type QueryKey } from '@tanstack/react-query';
import { useRef, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'react-router';

import { STAFF_PATH } from './address.ts';
import { InvitesTab } from './invites.tsx';
import { PeopleTab, type PeopleTabProps } from './people.tsx';
import { useReadPageAgain, useStaffClient } from './provider.tsx';

/** A tab of the app's own, after People and Invites, such as Master's roles (D-546). */
export interface StaffPageTab {
  /** The tab in the address: `/staff?view=<id>`. */
  id: string;
  label: string;
  /** What it reads, for the page's "Refresh". */
  routeKey: QueryKey;
  show: (part: RefObject<HTMLElement | null>) => ReactNode;
}

export interface StaffPageProps {
  /** A line under the title: whom the page has in this app. */
  about: string;
  /** The People tab with what the app adds to it. @default `PeopleTab` as it is */
  people?: (props: Pick<PeopleTabProps, 'part' | 'role'>) => ReactNode;
  /** @default none */
  tabs?: readonly StaffPageTab[];
}

/**
 * The Staff page (D-545, D-547): the people with their roles in places, and the invites. The tab and
 * the role to look at are in the address (DS-5.6); a name or an email looked for is not, since it is
 * personal.
 */
export function StaffPage({
  about,
  people = (props) => <PeopleTab {...props} />,
  tabs = [],
}: StaffPageProps) {
  const client = useStaffClient();
  const readPageAgain = useReadPageAgain();
  const search = new URLSearchParams(useLocation().search);
  const part = useRef<HTMLElement>(null);
  const askedRole = search.get('role') ?? '';
  const role = isSubRoleId(askedRole)
    ? askedRole
    : (STAFF_ACCOUNT_ROLES.find((each) => each === askedRole) ?? null);
  const first: StaffPageTab = {
    id: 'people',
    label: 'People',
    routeKey: client.staff.routeKey,
    show: () => people({ part, role }),
  };
  const all: StaffPageTab[] = [
    first,
    {
      id: 'invites',
      label: 'Invites',
      routeKey: client.invites.routeKey,
      show: () => <InvitesTab part={part} />,
    },
    ...tabs,
  ];
  const view = all.find(({ id }) => id === search.get('view')) ?? first;
  const isFetching = useIsFetching({ queryKey: view.routeKey }) > 0;
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Staff
        </h1>
        <p className="text-foreground-muted">
          {about} Every change needs a fresh code and is kept in the audit trail.
        </p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choices
          label="Staff"
          items={all.map((each) => ({
            id: each.id,
            label: each.label,
            href: each === first ? STAFF_PATH : `${STAFF_PATH}?view=${each.id}`,
            active: each === view,
          }))}
        />
        <IconButton
          variant="ghost"
          label="Refresh"
          icon={<RefreshIcon size={20} />}
          isPending={isFetching}
          onPress={() => void readPageAgain()}
        />
      </div>
      <section
        ref={part}
        aria-labelledby="staff-view"
        tabIndex={-1}
        className="flex flex-col gap-4 rounded-xl focus-visible:focus-ring"
      >
        <h2 id="staff-view" className="sr-only">
          {view.label}
        </h2>
        {view.show(part)}
      </section>
    </div>
  );
}

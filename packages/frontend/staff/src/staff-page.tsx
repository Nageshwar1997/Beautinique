import { isSubRoleId, STAFF_ACCOUNT_ROLES } from '@beautinique/shared-contracts';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';

import { StaffFrame, type StaffView } from './frame.tsx';
import { InvitesTab } from './invites.tsx';
import { PeopleTab, type PeopleTabProps } from './people.tsx';
import { useReadPageAgain, useStaffClient } from './provider.tsx';

/** A tab of the app's own, after People and Invites, such as Master's roles (D-546). */
export type StaffPageTab = StaffView;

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
  const askedRole = new URLSearchParams(useLocation().search).get('role') ?? '';
  const role = isSubRoleId(askedRole)
    ? askedRole
    : (STAFF_ACCOUNT_ROLES.find((each) => each === askedRole) ?? null);
  return (
    <StaffFrame
      about={about}
      views={[
        {
          id: 'people',
          label: 'People',
          routeKey: client.staff.routeKey,
          show: (part) => people({ part, role }),
        },
        {
          id: 'invites',
          label: 'Invites',
          routeKey: client.invites.routeKey,
          show: (part) => <InvitesTab part={part} />,
        },
        ...tabs,
      ]}
      refresh={readPageAgain}
    />
  );
}

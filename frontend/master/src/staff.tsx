import { PeopleTab, StaffPage, type PeopleTabProps } from '@beautinique/frontend-staff';
import { STAFF_ACCOUNT_ROLES } from '@beautinique/shared-contracts';

import { useMasterClient } from './master.tsx';
import { useAuthenticatorReset } from './reset-authenticator.tsx';
import { SellersTab } from './sellers.tsx';
import { RolesTab } from './staff-roles.tsx';

// Master's Staff page (D-545): the page that every app of the areas has, with everyone in it, and
// what is Master's alone: the reset of an authenticator (SR-037), the roles that Master makes
// (D-546), and the sellers' accounts (D-551).

/** The people, each with the reset of their authenticator. */
function People(props: Pick<PeopleTabProps, 'part' | 'role'>) {
  const reset = useAuthenticatorReset({ app: 'their app' });
  return (
    <>
      <PeopleTab {...props} roles={STAFF_ACCOUNT_ROLES} action={reset.button} />
      {reset.dialogs}
    </>
  );
}

/** The Staff page: the people with their roles in places, the invites, the roles, the sellers. */
export function Staff() {
  const client = useMasterClient();
  return (
    <StaffPage
      about="Who works here, their role and their places."
      people={(props) => <People {...props} />}
      tabs={[
        {
          id: 'roles',
          label: 'Roles',
          routeKey: client.subRoles.routeKey,
          show: (part) => <RolesTab part={part} />,
        },
        {
          id: 'sellers',
          label: 'Sellers',
          routeKey: client.sellers.routeKey,
          show: () => <SellersTab />,
        },
      ]}
    />
  );
}

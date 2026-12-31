import { StaffFrame } from '@beautinique/frontend-staff';

import { useSellerClient } from '../seller.tsx';
import { InvitesTab } from './invites.tsx';
import { PeopleTab } from './people.tsx';
import { useReadStaffAgain } from './store-staff.ts';

/** `/staff`: the people of one's own store and its invites, for its Account Owner alone (D-554). */
export function StaffPage() {
  const { routeKey } = useSellerClient().storeStaff;
  return (
    <StaffFrame
      about="The people who work in your store."
      views={[
        { id: 'people', label: 'People', routeKey, show: (part) => <PeopleTab part={part} /> },
        { id: 'invites', label: 'Invites', routeKey, show: (part) => <InvitesTab part={part} /> },
      ]}
      refresh={useReadStaffAgain()}
    />
  );
}

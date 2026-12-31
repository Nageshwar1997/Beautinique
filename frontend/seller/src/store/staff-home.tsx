import { Card } from '@beautinique/frontend-app-shell';
import { dayWords } from '@beautinique/frontend-areas';
import type { CurrentSession } from '@beautinique/frontend-auth-ui';
import { STORE_ROLE_NAMES } from '@beautinique/shared-contracts';

import { StoreOnHome } from './home.tsx';

export type StoreRoleOfSession = NonNullable<CurrentSession['storeRole']>;

/** Home of one of a store's own staff (D-554 rule 4): their role, and the record of the store. */
export function StoreStaffHome({ role, lastDay }: StoreRoleOfSession) {
  return (
    <>
      <Card title={`Your role: ${STORE_ROLE_NAMES[role]}`} index={0} headingLevel={2}>
        <p className="text-foreground-muted">
          The work of this role is not in the app yet: it comes with a later release. For now you
          can see the record of the store you work in.
        </p>
        <p className="text-foreground-muted">
          Your role is yours until the end of {dayWords(lastDay)}. The Account Owner of the store
          can change that day.
        </p>
      </Card>
      <StoreOnHome isOwner={false} />
    </>
  );
}

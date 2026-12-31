import { ReadProblem } from '@beautinique/frontend-app-shell';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Skeleton } from '@beautinique/frontend-components';
import type { SellerContacts, StoreContacts } from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import {
  CONTACTS_FORM,
  ContactsFields,
  contactsValues,
  type ContactsTyped,
} from '../onboarding/contacts.tsx';
import { HoldProvider } from '../onboarding/hold.tsx';
import { ValueForm } from '../onboarding/section-form.tsx';
import { SubPage } from '../page.tsx';
import { useSellerClient } from '../seller.tsx';

// Who customers reach, once the store is approved (D-554 rule 1): its Account Owner changes it by
// themselves, at once. Everything else of the store changes only through Seller Ops.

/** `/store/contacts`, for the Account Owner. */
export function StoreContactsPage() {
  const client = useSellerClient();
  const queryClient = useQueryClient();
  const { toasts } = useDashboardAuth();
  const page = useQuery(client.storeContacts.query());
  const { queryKey } = client.storeContacts.query();
  return (
    <SubPage
      title="Who customers reach"
      about="Customer care and your grievance officer. They are shown with every product, and a change is there at once."
    >
      <ReadProblem page={page} route={client.storeContacts.route} what="The contacts" />
      {page.isPending ? (
        <div aria-busy="true">
          <p role="status" className="sr-only">
            Loading the contacts
          </p>
          <Skeleton shape="block" className="h-96 w-full" />
        </div>
      ) : page.data === undefined ? null : (
        <HoldProvider>
          <ValueForm<ContactsTyped, SellerContacts>
            title="Contacts for customers"
            record={page.data}
            part={CONTACTS_FORM}
            valuesOf={contactsValues}
            first="customerCare.email"
            route={client.storeContactsChange.route}
            save={async (body) => {
              const after = await client.storeContactsChange({ body });
              // A read that is on its way is older than this, and would put the old one back.
              void queryClient.cancelQueries({ queryKey });
              queryClient.setQueryData<StoreContacts>(queryKey, after);
              toasts.add({
                tone: 'success',
                title: 'Saved',
                description: 'Customers reach these contacts from now on.',
              });
              return after;
            }}
            readAgain={() => queryClient.invalidateQueries({ queryKey })}
          >
            {({ control }) => <ContactsFields control={control} />}
          </ValueForm>
        </HoldProvider>
      )}
    </SubPage>
  );
}

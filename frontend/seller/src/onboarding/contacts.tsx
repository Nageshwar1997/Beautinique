import { Card } from '@beautinique/frontend-app-shell';
import { Link } from '@beautinique/frontend-components';
import { TextFormField } from '@beautinique/frontend-forms';
import { sellerContactsSchema, type SellerContacts } from '@beautinique/shared-contracts';
import type { UseFormReturn } from 'react-hook-form';
import { object, string, type output } from 'zod';

import { useSellerClient } from '../seller.tsx';
import { STORE_CONTACTS_PATH } from '../store/store.ts';
import { SectionDetails } from './details.tsx';
import { SectionForm, type PartForm } from './section-form.tsx';
import { SectionPage } from './section-page.tsx';

// Who the customers reach (D-238, CL-060): both are on the page of every product.

const typed = object({
  customerCare: object({ email: string(), phone: string() }),
  grievanceOfficer: object({ name: string(), email: string(), phone: string() }),
});
export type ContactsTyped = output<typeof typed>;

const WORDS: Readonly<Record<string, readonly [string, string]>> = {
  name: ['Write the name of the officer.', 'Write a name of 2 letters or more, and no link.'],
  email: ['Write an email address.', 'Write the whole email address, like care@example.com.'],
  phone: [
    'Write a phone number.',
    'Write 10 digits, or 11 with the 0 or the code of the city, without spaces.',
  ],
};

export const CONTACTS_FORM: PartForm<ContactsTyped, SellerContacts> = {
  typed,
  contract: sellerContactsSchema,
  toValue: (its) => its,
  fieldOf: (path) => path,
  words(field, its) {
    const [who = '', what = ''] = field.split('.');
    const value = (its as Readonly<Record<string, Readonly<Record<string, string>>>>)[who]?.[what];
    const [empty = '', wrong = ''] = WORDS[what] ?? [];
    return value === undefined || value.trim() === '' ? empty : wrong;
  },
};

export const contactsValues = (value: SellerContacts | null): ContactsTyped =>
  value ?? {
    customerCare: { email: '', phone: '' },
    grievanceOfficer: { name: '', email: '', phone: '' },
  };

/** The fields of the form, here and on the page of an approved store (D-554 rule 1). */
export function ContactsFields({
  control,
}: Pick<UseFormReturn<ContactsTyped, unknown, SellerContacts>, 'control'>) {
  return (
    <>
      <p className="text-foreground-muted">
        Everyone who opens a product of yours sees these, so do not write your own number or email
        here.
      </p>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-semibold">Customer care</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextFormField
            control={control}
            name="customerCare.email"
            label="Email of customer care"
            type="email"
            autoComplete="off"
          />
          <TextFormField
            control={control}
            name="customerCare.phone"
            label="Phone of customer care"
            type="tel"
            autoComplete="off"
          />
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-semibold">Grievance officer</legend>
        <TextFormField
          control={control}
          name="grievanceOfficer.name"
          label="Name of the officer"
          description="Who answers a complaint that customer care did not settle."
          autoComplete="off"
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextFormField
            control={control}
            name="grievanceOfficer.email"
            label="Email of the officer"
            type="email"
            autoComplete="off"
          />
          <TextFormField
            control={control}
            name="grievanceOfficer.phone"
            label="Phone of the officer"
            type="tel"
            autoComplete="off"
          />
        </div>
      </fieldset>
    </>
  );
}

export function ContactsPage() {
  const client = useSellerClient();
  return (
    <SectionPage
      section="contacts"
      details={(application) => (
        <>
          <Card title="What you sent" index={0} headingLevel={2}>
            <SectionDetails section="contacts" application={application} />
          </Card>
          {application.status === 'approved' ? (
            <p className="text-foreground-muted">
              Your store is open, so you change these on their own page:{' '}
              <Link href={STORE_CONTACTS_PATH}>Who customers reach</Link>.
            </p>
          ) : null}
        </>
      )}
    >
      {(application) => (
        <SectionForm<ContactsTyped, SellerContacts>
          section="contacts"
          title="Who customers reach"
          application={application}
          part={CONTACTS_FORM}
          valuesOf={contactsValues}
          first="customerCare.email"
          save={(body) => client.applicationContacts({ body })}
        >
          {({ control }) => <ContactsFields control={control} />}
        </SectionForm>
      )}
    </SectionPage>
  );
}

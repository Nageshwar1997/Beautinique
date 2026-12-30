import { Badge } from '@beautinique/frontend-components';
import type { SellerApplication, SellerSection } from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useSellerClient } from '../seller.tsx';
import { dayOf } from './application.tsx';
import { DocumentList, documentsOf } from './documents.tsx';

// Each part to read: before it is sent, while it is with Seller Ops, and once it is approved.

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:grid sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-sm text-foreground-muted">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

const Details = ({ children }: { children: ReactNode }) => (
  <dl className="flex flex-col gap-3">{children}</dl>
);
const Nothing = () => <p className="text-foreground-muted">Nothing is filled in yet.</p>;

/** What the forms choose from: a state by its code, and whether the numbers are dummy ones. */
function useOptions() {
  const client = useSellerClient();
  const options = useQuery(client.applicationOptions.query());
  const names = new Map(options.data?.states.map(({ code, name }) => [code, name]));
  return {
    /** Its code while the list is not there. */
    nameOf: (code: number) => names.get(code) ?? `State ${String(code)}`,
    dummy: options.data?.gstinCheck === 'dummy' ? <Badge tone="warning">DUMMY</Badge> : null,
  };
}

function BusinessDetails({ application }: { application: SellerApplication }) {
  const { nameOf, dummy } = useOptions();
  const { value } = application.business;
  if (value === null) return <Nothing />;
  return (
    <Details>
      <Detail label="Name">{value.name}</Detail>
      <Detail label="Address">
        {[...value.addressLines, value.city, nameOf(value.stateCode)].join(', ')} {value.pincode}
      </Detail>
      <Detail label="Website">{value.website ?? 'None'}</Detail>
      <Detail label="MSME number">
        {value.msmeNumber === null ? (
          'None'
        ) : (
          <>
            {value.msmeNumber} {dummy}
          </>
        )}
      </Detail>
      <Detail label="Plastic EPR">
        {value.epr.kind === 'registered' ? (
          <>
            {value.epr.number} {dummy}
          </>
        ) : (
          'A micro or small enterprise, so none is asked for'
        )}
      </Detail>
      <Detail label="Related to Beautinique">
        {value.relatedParty
          ? `Yes, ${String(value.platformEquityPercent)}% is owned by its group`
          : 'No'}
      </Detail>
    </Details>
  );
}

export const RELATION_WORDS = Object.freeze({
  owner: 'We own the brand',
  distributor: 'We are its authorised distributor',
});

function BrandDetails({ application }: { application: SellerApplication }) {
  const { value } = application.brand;
  if (value === null) return <Nothing />;
  return (
    <Details>
      <Detail label="Brand">{value.name}</Detail>
      <Detail label="Your right to it">{RELATION_WORDS[value.relation]}</Detail>
    </Details>
  );
}

function GstDetails({ application }: { application: SellerApplication }) {
  const { nameOf, dummy } = useOptions();
  const { value } = application.gst;
  if (value === null) return <Nothing />;
  return (
    <div className="flex flex-col gap-5">
      {value.registrations.map(({ stateCode, gstin }) => (
        <div key={stateCode} className="flex flex-col gap-3">
          <Details>
            <Detail label={nameOf(stateCode)}>
              {gstin} {dummy}
            </Detail>
          </Details>
          <DocumentList
            label={`GST certificate of ${nameOf(stateCode)}`}
            documents={documentsOf(application, 'gstCertificate', stateCode)}
          />
        </div>
      ))}
    </div>
  );
}

function ContactsDetails({ application }: { application: SellerApplication }) {
  const { value } = application.contacts;
  if (value === null) return <Nothing />;
  const { customerCare, grievanceOfficer } = value;
  return (
    <Details>
      <Detail label="Customer care">
        {customerCare.email}, {customerCare.phone}
      </Detail>
      <Detail label="Grievance officer">
        {grievanceOfficer.name}, {grievanceOfficer.email}, {grievanceOfficer.phone}
      </Detail>
    </Details>
  );
}

function AgreementDetails({ application }: { application: SellerApplication }) {
  const { agreed } = application.agreement;
  return (
    <p>
      {agreed === null
        ? 'You have not agreed to it yet.'
        : `You agreed to version ${agreed.version} on ${dayOf(agreed.at)}, and gave its undertaking.`}
    </p>
  );
}

/** A part to read, with its documents. */
export function SectionDetails({
  section,
  application,
}: {
  section: SellerSection;
  application: SellerApplication;
}) {
  switch (section) {
    case 'business':
      return (
        <div className="flex flex-col gap-5">
          <BusinessDetails application={application} />
          <DocumentList label="PAN card" documents={documentsOf(application, 'pan')} />
        </div>
      );
    case 'brand':
      return (
        <div className="flex flex-col gap-5">
          <BrandDetails application={application} />
          <DocumentList
            label="Proof of the brand"
            documents={documentsOf(application, 'brandProof')}
          />
        </div>
      );
    case 'gst':
      return <GstDetails application={application} />;
    case 'contacts':
      return <ContactsDetails application={application} />;
    case 'agreement':
      return <AgreementDetails application={application} />;
  }
}

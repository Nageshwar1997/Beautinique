import { Badge } from '@beautinique/frontend-components';
import {
  BrandDetails,
  BusinessDetails,
  ContactsDetails,
  DocumentList,
  GstDetails,
  documentsOf,
} from '@beautinique/frontend-sellers';
import type { SellerApplication, SellerSection } from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';

import { useSellerClient } from '../seller.tsx';
import { dayOf } from './application.tsx';
import { useOpenDocument } from './documents.tsx';

// Each part to read: before it is sent, while it is with Seller Ops, and once it is approved. It
// looks as it does to Seller Ops.

const Nothing = () => <p className="text-foreground-muted">Nothing is filled in yet.</p>;

/** What the forms choose from: a state by its code, and whether the numbers are dummy ones. */
function useOptions() {
  const client = useSellerClient();
  const options = useQuery(client.applicationOptions.query());
  const names = new Map(options.data?.states.map(({ code, name }) => [code, name]));
  return {
    /** Its code while the list is not there. */
    stateName: (code: number) => names.get(code) ?? `State ${String(code)}`,
    numberNote: options.data?.gstinCheck === 'dummy' ? <Badge tone="warning">DUMMY</Badge> : null,
  };
}

/** A part to read, with its documents. */
export function SectionDetails({
  section,
  application,
}: {
  section: SellerSection;
  application: SellerApplication;
}) {
  const options = useOptions();
  const open = useOpenDocument();
  const { business, brand, gst, contacts, agreement, documents } = application;
  switch (section) {
    case 'business':
      return (
        <div className="flex flex-col gap-5">
          {business.value === null ? (
            <Nothing />
          ) : (
            <BusinessDetails value={business.value} {...options} />
          )}
          <DocumentList label="PAN card" documents={documentsOf(documents, 'pan')} open={open} />
        </div>
      );
    case 'brand':
      return (
        <div className="flex flex-col gap-5">
          {brand.value === null ? <Nothing /> : <BrandDetails value={brand.value} />}
          <DocumentList
            label="Proof of the brand"
            documents={documentsOf(documents, 'brandProof')}
            open={open}
          />
        </div>
      );
    case 'gst':
      return gst.value === null ? (
        <Nothing />
      ) : (
        <GstDetails
          value={gst.value}
          {...options}
          certificate={(stateCode, name) => (
            <DocumentList
              label={`GST certificate of ${name}`}
              documents={documentsOf(documents, 'gstCertificate', stateCode)}
              open={open}
            />
          )}
        />
      );
    case 'contacts':
      return contacts.value === null ? <Nothing /> : <ContactsDetails value={contacts.value} />;
    case 'agreement':
      return (
        <p>
          {agreement.agreed === null
            ? 'You have not agreed to it yet.'
            : `You agreed to version ${agreement.agreed.version} on ${dayOf(agreement.agreed.at)}, and gave its undertaking.`}
        </p>
      );
  }
}

import type { SellerReview, SellerSection } from '@beautinique/shared-contracts';

import { BrandDetails, BusinessDetails, ContactsDetails, GstDetails } from './details.tsx';
import { DocumentList, documentsOf, type OpenDocument } from './documents.tsx';
import { dayOf } from './words.ts';

const Nothing = () => <p className="text-foreground-muted">It is deleted.</p>;

export interface ReviewSectionProps {
  section: SellerSection;
  review: SellerReview;
  /** Asks for the link to a document; without it the documents are only named. */
  open?: OpenDocument;
}

/** A part of an application as the staff read it, with its documents (D-553 rule 5). */
export function ReviewSection({ section, review, open }: ReviewSectionProps) {
  const { business, brand, gst, contacts, agreement, documents, states } = review;
  const names = new Map(states.map(({ code, name }) => [code, name]));
  const stateName = (code: number) => names.get(code) ?? `State ${String(code)}`;
  const opening = open === undefined ? {} : { open };
  switch (section) {
    case 'business':
      return business === null ? (
        <Nothing />
      ) : (
        <div className="flex flex-col gap-5">
          <BusinessDetails value={business} stateName={stateName} />
          <DocumentList label="PAN card" documents={documentsOf(documents, 'pan')} {...opening} />
        </div>
      );
    case 'brand':
      return brand === null ? (
        <Nothing />
      ) : (
        <div className="flex flex-col gap-5">
          <BrandDetails value={brand} />
          <DocumentList
            label="Proof of the brand"
            documents={documentsOf(documents, 'brandProof')}
            {...opening}
          />
        </div>
      );
    case 'gst':
      return gst === null ? (
        <Nothing />
      ) : (
        <GstDetails
          value={gst}
          stateName={stateName}
          certificate={(stateCode, name) => (
            <DocumentList
              label={`GST certificate of ${name}`}
              documents={documentsOf(documents, 'gstCertificate', stateCode)}
              {...opening}
            />
          )}
        />
      );
    case 'contacts':
      return contacts === null ? <Nothing /> : <ContactsDetails value={contacts} />;
    case 'agreement':
      return agreement === null ? (
        <Nothing />
      ) : (
        <p>
          They agreed to version {agreement.version} on {dayOf(agreement.at)}, and gave its
          undertaking.
        </p>
      );
  }
}

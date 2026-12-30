import type {
  BrandRelation,
  SellerBrand,
  SellerBusiness,
  SellerContacts,
  SellerGst,
} from '@beautinique/shared-contracts';
import type { ReactNode } from 'react';

// Each part of an application to read: for Seller Ops and Master, and in the Seller app for the one
// who filled it in (D-552 rule 3).

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:grid sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-sm text-foreground-muted">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

export const Details = ({ children }: { children: ReactNode }) => (
  <dl className="flex flex-col gap-3">{children}</dl>
);

interface PartProps<Value> {
  value: Value;
  /** The name of a state by its code. */
  stateName: (code: number) => string;
  /** Next to every number of a registration, such as a mark that it is a dummy one. */
  numberNote?: ReactNode;
}

export function BusinessDetails({ value, stateName, numberNote }: PartProps<SellerBusiness>) {
  return (
    <Details>
      <Detail label="Name">{value.name}</Detail>
      <Detail label="Address">
        {[...value.addressLines, value.city, stateName(value.stateCode)].join(', ')} {value.pincode}
      </Detail>
      <Detail label="Website">{value.website ?? 'None'}</Detail>
      <Detail label="MSME number">
        {value.msmeNumber === null ? (
          'None'
        ) : (
          <>
            {value.msmeNumber} {numberNote}
          </>
        )}
      </Detail>
      <Detail label="Plastic EPR">
        {value.epr.kind === 'registered' ? (
          <>
            {value.epr.number} {numberNote}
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

/** What the seller says of the brand, in their own words. */
export const RELATION_WORDS: Readonly<Record<BrandRelation, string>> = Object.freeze({
  owner: 'We own the brand',
  distributor: 'We are its authorised distributor',
});

export function BrandDetails({ value }: Pick<PartProps<SellerBrand>, 'value'>) {
  return (
    <Details>
      <Detail label="Brand">{value.name}</Detail>
      <Detail label="Right to it">{RELATION_WORDS[value.relation]}</Detail>
    </Details>
  );
}

export interface GstDetailsProps extends PartProps<SellerGst> {
  /** The certificate of a state, under its GSTIN. */
  certificate: (stateCode: number, stateName: string) => ReactNode;
}

export function GstDetails({ value, stateName, numberNote, certificate }: GstDetailsProps) {
  return (
    <div className="flex flex-col gap-5">
      {value.registrations.map(({ stateCode, gstin }) => (
        <div key={stateCode} className="flex flex-col gap-3">
          <Details>
            <Detail label={stateName(stateCode)}>
              {gstin} {numberNote}
            </Detail>
          </Details>
          {certificate(stateCode, stateName(stateCode))}
        </div>
      ))}
    </div>
  );
}

export function ContactsDetails({ value }: Pick<PartProps<SellerContacts>, 'value'>) {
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

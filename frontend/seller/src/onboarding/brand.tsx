import { Card } from '@beautinique/frontend-app-shell';
import { Radio } from '@beautinique/frontend-components';
import { RadioGroupFormField, TextFormField } from '@beautinique/frontend-forms';
import { RELATION_WORDS } from '@beautinique/frontend-sellers';
import {
  BRAND_NAME_MAX,
  BRAND_RELATIONS,
  sellerBrandSchema,
  type SellerBrand,
} from '@beautinique/shared-contracts';
import { object, string, type output } from 'zod';

import { useSellerClient } from '../seller.tsx';
import { SectionDetails } from './details.tsx';
import { DocumentField } from './documents.tsx';
import { SectionForm, type PartForm } from './section-form.tsx';
import { SectionPage } from './section-page.tsx';

// The brand of the application (D-552 rules 4 and 5): one, with who the seller is to it.

const typed = object({ name: string(), relation: string() });
export type BrandTyped = output<typeof typed>;

export const BRAND_FORM: PartForm<BrandTyped, SellerBrand> = {
  typed,
  contract: sellerBrandSchema,
  toValue: (its) => its,
  fieldOf: (path) => path,
  words: (field, { name }) =>
    field === 'relation'
      ? 'Choose one of the two.'
      : name.trim() === ''
        ? 'Write the name of the brand.'
        : `Write the name as on the products: up to ${String(BRAND_NAME_MAX)} letters, and no link.`,
};

export const brandValues = (value: SellerBrand | null): BrandTyped => ({
  name: value?.name ?? '',
  relation: value?.relation ?? '',
});

export function BrandPage() {
  const client = useSellerClient();
  return (
    <SectionPage
      section="brand"
      details={(application) => (
        <Card title="What you sent" index={0} headingLevel={2}>
          <SectionDetails section="brand" application={application} />
        </Card>
      )}
    >
      {(application) => (
        <>
          <SectionForm<BrandTyped, SellerBrand>
            section="brand"
            title="About the brand"
            application={application}
            part={BRAND_FORM}
            valuesOf={brandValues}
            first="name"
            save={(body) => client.applicationBrand({ body })}
          >
            {({ control }) => (
              <>
                <TextFormField
                  control={control}
                  name="name"
                  label="Name of the brand"
                  description="One for now. More brands come once you sell here."
                  autoComplete="off"
                />
                <RadioGroupFormField
                  control={control}
                  name="relation"
                  label="What is the brand to you?"
                  description="A brand has one seller here. If its owner comes later, the owner goes first."
                >
                  {BRAND_RELATIONS.map((relation) => (
                    <Radio key={relation} value={relation}>
                      {RELATION_WORDS[relation]}
                    </Radio>
                  ))}
                </RadioGroupFormField>
              </>
            )}
          </SectionForm>
          <Card title="Proof of the brand" index={1} headingLevel={2}>
            <DocumentField
              application={application}
              kind="brandProof"
              label="One to three files"
              description="The trademark's certificate or application, or the letter that lets you sell the brand. Only dummy ones. Each is kept as soon as it is added."
            />
          </Card>
        </>
      )}
    </SectionPage>
  );
}

import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { Radio, useMotionPreset, type PickerOption } from '@beautinique/frontend-components';
import { RadioGroupFormField, SelectFormField, TextFormField } from '@beautinique/frontend-forms';
import {
  sellerBusinessSchema,
  type GstinCheck,
  type SellerBusiness,
} from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { useWatch } from 'react-hook-form';
import { object, string, type output } from 'zod';

import { useSellerClient } from '../seller.tsx';
import { SectionDetails } from './details.tsx';
import { DocumentField } from './documents.tsx';
import { SectionForm, type FieldIssue, type PartForm } from './section-form.tsx';
import { SectionPage } from './section-page.tsx';

// The business behind the seller (CL-060, D-238), as its papers have it, and its PAN card.

const typed = object({
  name: string(),
  line1: string(),
  line2: string(),
  line3: string(),
  city: string(),
  state: string().nullable(),
  pincode: string(),
  website: string(),
  msmeNumber: string(),
  epr: string(),
  eprNumber: string(),
  relatedParty: string(),
  percent: string(),
});
export type BusinessTyped = output<typeof typed>;

const LINES = ['line1', 'line2', 'line3'] as const;
const linesOf = (its: BusinessTyped) => LINES.filter((line) => its[line].trim() !== '');
const orNull = (text: string) => (text.trim() === '' ? null : text);

const FIELDS: Readonly<Record<string, string>> = {
  stateCode: 'state',
  epr: 'epr',
  'epr.kind': 'epr',
  'epr.number': 'eprNumber',
  platformEquityPercent: 'percent',
};

const NUMBER = 'Write 5 to 40 letters, digits and hyphens, as on its certificate.';
/** What to do about a field, when it is empty and when it is not right. */
const WORDS: Readonly<Record<string, readonly [string, string]>> = {
  name: [
    'Write the name of the business.',
    'Write the name as on its papers: 2 to 120 letters, and no link.',
  ],
  line1: ['Write the address.', 'Keep each line of the address to 120 letters, with no link.'],
  line2: ['', 'Keep each line of the address to 120 letters, with no link.'],
  line3: ['', 'Keep each line of the address to 120 letters, with no link.'],
  city: ['Write the city, town or village.', 'Write 2 to 80 letters, and no link.'],
  state: ['Choose the state.', 'Choose a state from the list.'],
  pincode: ['Write the pincode.', 'A pincode is six digits, like 411001.'],
  website: ['', 'Write the whole address, like https://example.com.'],
  msmeNumber: ['', NUMBER],
  epr: ['Choose one of the two.', 'Choose one of the two.'],
  eprNumber: ['Write the EPR number.', NUMBER],
  relatedParty: ['Choose yes or no.', 'Choose yes or no.'],
  percent: ['Write how much, from 0 to 100.', 'Write a whole number from 0 to 100.'],
};

const DUMMY = /^DUMMY/i;
const DUMMY_WORDS = 'Use a dummy number that starts with DUMMY, like DUMMY-12345.';

/** The numbers of registrations are checked as the GSTINs are (D-552 rule 9): dummy or real. */
export const businessForm = (check: GstinCheck): PartForm<BusinessTyped, SellerBusiness> => ({
  typed,
  contract: sellerBusinessSchema,
  toValue: (its) => ({
    name: its.name,
    addressLines: linesOf(its).map((line) => its[line]),
    city: its.city,
    stateCode: Number(its.state ?? Number.NaN),
    pincode: its.pincode,
    website: orNull(its.website),
    msmeNumber: orNull(its.msmeNumber),
    epr: its.epr === 'registered' ? { kind: its.epr, number: its.eprNumber } : { kind: its.epr },
    relatedParty: its.relatedParty === '' ? undefined : its.relatedParty === 'yes',
    // Only a related party has a share, so a number that is left in the field does not count.
    platformEquityPercent:
      its.relatedParty === 'yes' ? Number(its.percent.trim() === '' ? Number.NaN : its.percent) : 0,
  }),
  fieldOf(path, its) {
    if (path === 'addressLines') return 'line1';
    // The lines that are empty are not sent: the second of what was sent may be the third field.
    const line = /^addressLines\.(\d)/.exec(path);
    if (line !== null) return linesOf(its)[Number(line[1])] ?? 'line1';
    return FIELDS[path] ?? path;
  },
  words(field, its) {
    const [empty = '', wrong = ''] = WORDS[field] ?? [];
    const value = its[field as keyof BusinessTyped] ?? '';
    return value.trim() === '' ? empty : wrong;
  },
  more(its): readonly FieldIssue[] {
    if (check === 'real') return [];
    const numbers = [
      ['msmeNumber', its.msmeNumber],
      ['eprNumber', its.epr === 'registered' ? its.eprNumber : ''],
    ] as const;
    return numbers.flatMap(([field, value]) =>
      value.trim() === '' || DUMMY.test(value.trim()) ? [] : [{ field, message: DUMMY_WORDS }],
    );
  },
});

export const businessValues = (value: SellerBusiness | null): BusinessTyped => ({
  name: value?.name ?? '',
  line1: value?.addressLines[0] ?? '',
  line2: value?.addressLines[1] ?? '',
  line3: value?.addressLines[2] ?? '',
  city: value?.city ?? '',
  state: value === null ? null : String(value.stateCode),
  pincode: value?.pincode ?? '',
  website: value?.website ?? '',
  msmeNumber: value?.msmeNumber ?? '',
  epr: value?.epr.kind ?? '',
  eprNumber: value?.epr.kind === 'registered' ? value.epr.number : '',
  relatedParty: value === null ? '' : value.relatedParty ? 'yes' : 'no',
  percent: value?.relatedParty === true ? String(value.platformEquityPercent) : '',
});

/** A field that another one asks for: it opens and closes with it. */
export function Unfold({ isOpen, children }: { isOpen: boolean; children: ReactNode }) {
  const preset = useMotionPreset();
  return (
    <AnimatePresence initial={false}>
      {isOpen ? (
        <m.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto', transition: preset.enter }}
          exit={{ opacity: 0, height: 0, transition: preset.exit }}
          // The room for the focus ring of a field, which the height would cut.
          className="-m-1 overflow-hidden p-1"
        >
          {children}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}

export function BusinessPage() {
  const client = useSellerClient();
  const options = useQuery(client.applicationOptions.query());
  const check = options.data?.gstinCheck ?? 'dummy';
  return (
    <SectionPage
      section="business"
      details={(application) => (
        <Card title="What you sent" index={0} headingLevel={2}>
          <SectionDetails section="business" application={application} />
        </Card>
      )}
    >
      {(application) => (
        <>
          <ReadProblem
            page={options}
            route={client.applicationOptions.route}
            what="The list of states"
          />
          <SectionForm<BusinessTyped, SellerBusiness>
            section="business"
            title="About the business"
            application={application}
            part={businessForm(check)}
            valuesOf={businessValues}
            first="name"
            save={(body) => client.applicationBusiness({ body })}
          >
            {(form) => (
              <Fields
                control={form.control}
                isDummy={check === 'dummy'}
                states={(options.data?.states ?? []).map(({ code, name }) => ({
                  value: String(code),
                  label: name,
                }))}
              />
            )}
          </SectionForm>
          <Card title="PAN card" index={1} headingLevel={2}>
            <DocumentField
              application={application}
              kind="pan"
              label="Copy of the PAN card"
              description="Of the business, or of its owner. Only a dummy one, never a real card. It is kept as soon as it is added."
            />
          </Card>
        </>
      )}
    </SectionPage>
  );
}

function Fields({
  control,
  isDummy,
  states,
}: {
  control: Parameters<typeof TextFormField<BusinessTyped, SellerBusiness>>[0]['control'];
  isDummy: boolean;
  states: readonly PickerOption[];
}) {
  const [epr, relatedParty] = useWatch({ control, name: ['epr', 'relatedParty'] });
  const number = isDummy ? { description: 'A dummy one that starts with DUMMY.' } : {};
  return (
    <>
      <TextFormField
        control={control}
        name="name"
        label="Name of the business"
        description="As on its papers."
        autoComplete="organization"
      />
      <TextFormField control={control} name="line1" label="Address" autoComplete="address-line1" />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextFormField
          control={control}
          name="line2"
          label="Address, second line (optional)"
          autoComplete="address-line2"
        />
        <TextFormField
          control={control}
          name="line3"
          label="Address, third line (optional)"
          autoComplete="address-line3"
        />
        <TextFormField
          control={control}
          name="city"
          label="City, town or village"
          autoComplete="address-level2"
        />
        <TextFormField
          control={control}
          name="pincode"
          label="Pincode"
          inputMode="numeric"
          autoComplete="postal-code"
        />
      </div>
      <SelectFormField control={control} name="state" label="State" options={states} />
      <TextFormField
        control={control}
        name="website"
        label="Website (optional)"
        type="url"
        inputMode="url"
        autoComplete="url"
        placeholder="https://"
      />
      <TextFormField
        control={control}
        name="msmeNumber"
        label="MSME (Udyam) number (optional)"
        {...number}
        autoComplete="off"
      />
      <RadioGroupFormField
        control={control}
        name="epr"
        label="Plastic packaging (EPR)"
        description="Who sells goods in plastic packaging registers with the Pollution Control Board. A micro or small enterprise does not have to."
      >
        <Radio value="registered">We are registered</Radio>
        <Radio value="smallEnterprise">We are a micro or small enterprise</Radio>
      </RadioGroupFormField>
      <Unfold isOpen={epr === 'registered'}>
        <TextFormField
          control={control}
          name="eprNumber"
          label="EPR number"
          {...number}
          autoComplete="off"
        />
      </Unfold>
      <RadioGroupFormField
        control={control}
        name="relatedParty"
        label="Is the business related to Beautinique?"
        description="Such as a company of the same group, or one with the same owners."
      >
        <Radio value="no">No</Radio>
        <Radio value="yes">Yes</Radio>
      </RadioGroupFormField>
      <Unfold isOpen={relatedParty === 'yes'}>
        <TextFormField
          control={control}
          name="percent"
          label="How much of it Beautinique's group owns, in percent"
          inputMode="numeric"
          autoComplete="off"
        />
      </Unfold>
    </>
  );
}

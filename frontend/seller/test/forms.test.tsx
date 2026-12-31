import {
  sellerBrandSchema,
  sellerBusinessSchema,
  sellerContactsSchema,
  sellerGstSchema,
  type SellerApplication,
} from '@beautinique/shared-contracts';
import { makeDummyGstin } from '@beautinique/shared-validators';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { BRAND_FORM, brandValues } from '../src/onboarding/brand.tsx';
import { businessForm, businessValues, type BusinessTyped } from '../src/onboarding/business.tsx';
import { CONTACTS_FORM, contactsValues } from '../src/onboarding/contacts.tsx';
import { gstForm, gstValues, statesOf } from '../src/onboarding/gst.tsx';
import { partSchema } from '../src/onboarding/section-form.tsx';
import {
  BUSINESS,
  GOA,
  MAHARASHTRA,
  apiError,
  application,
  documentOf,
  fails,
  openSeller,
  whole,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const errorsOf = (read: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => read.error?.issues.map(({ path, message }) => [path.map(String).join('.'), message]) ?? [];

describe('what a form takes is what the contract takes', () => {
  const business = partSchema(businessForm('dummy'));
  const full: BusinessTyped = {
    ...businessValues(BUSINESS),
    line3: 'Baner',
    website: 'https://asha.example',
    msmeNumber: 'dummy-udyam-1',
    epr: 'registered',
    eprNumber: 'DUMMY-EPR-1',
    relatedParty: 'yes',
    percent: '26',
  };

  it('a business goes there and back, and its empty lines and fields are not sent', () => {
    const value = business.parse(full);
    expect(value).toMatchObject({
      addressLines: ['12 Lotus Lane', 'Near the lake', 'Baner'],
      msmeNumber: 'DUMMY-UDYAM-1',
      epr: { kind: 'registered', number: 'DUMMY-EPR-1' },
      relatedParty: true,
      platformEquityPercent: 26,
    });
    expect(sellerBusinessSchema.parse(value)).toEqual(value);
    expect(business.parse(businessValues(BUSINESS))).toEqual(BUSINESS);
    // A share that was typed before "No" does not count.
    expect(business.parse({ ...full, relatedParty: 'no' }).platformEquityPercent).toBe(0);
  });

  it('an empty business says what to do in every field that has to be there', () => {
    expect(errorsOf(business.safeParse(businessValues(null)))).toEqual([
      ['name', 'Write the name of the business.'],
      ['line1', 'Write the address.'],
      ['city', 'Write the city, town or village.'],
      ['state', 'Choose the state.'],
      ['pincode', 'Write the pincode.'],
      ['epr', 'Choose one of the two.'],
      ['relatedParty', 'Choose yes or no.'],
    ]);
  });

  it.each<[Partial<BusinessTyped>, string, RegExp]>([
    [{ name: 'A' }, 'name', /2 to 120/],
    [{ name: 'www.asha.example' }, 'name', /no link/],
    [{ line2: '', line3: 'x'.repeat(121) }, 'line3', /120/],
    [{ city: 'P' }, 'city', /2 to 80/],
    [{ pincode: '011001' }, 'pincode', /six digits/],
    [{ website: 'asha.example' }, 'website', /https/],
    [{ msmeNumber: 'UDYAM-MH-01' }, 'msmeNumber', /DUMMY/],
    [{ msmeNumber: 'D' }, 'msmeNumber', /5 to 40/],
    [{ eprNumber: 'CPCB-12345' }, 'eprNumber', /DUMMY/],
    [{ eprNumber: '' }, 'eprNumber', /Write the EPR number/],
    [{ percent: '' }, 'percent', /from 0 to 100/],
    [{ percent: '101' }, 'percent', /whole number/],
    [{ percent: '2.5' }, 'percent', /whole number/],
  ])('%o is refused at its field', (change, field, words) => {
    const errors = errorsOf(business.safeParse({ ...full, ...change }));
    expect(errors).toEqual([[field, expect.stringMatching(words)]]);
  });

  describe('once the forms take real numbers (D-552 rule 9)', () => {
    const typed = { ...full, msmeNumber: 'UDYAM-MH-01-0001234', eprNumber: 'CPCB-12345' };
    const value = partSchema(businessForm('real')).parse(typed);
    const its = whole({ business: { version: 1, value } });
    const applicationOptions = () =>
      Promise.resolve({ states: [GOA, MAHARASHTRA], gstinCheck: 'real' as const });

    it('a business is saved with them', async () => {
      expect(errorsOf(business.safeParse(typed))).toHaveLength(2);
      const { fake, user } = openSeller({
        path: '/application/business',
        application: its,
        replies: { applicationOptions, applicationBusiness: () => Promise.resolve(its) },
      });
      expect(await screen.findByLabelText('EPR number')).toHaveValue('CPCB-12345');
      await waitFor(() => {
        expect(screen.queryByText(/starts with DUMMY/)).toBeNull();
      });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(fake.inputs('applicationBusiness')).toEqual([{ body: { version: 1, value } }]);
      });
    });

    it('nothing on the review is marked as a dummy', async () => {
      openSeller({
        path: '/application/review',
        application: its,
        replies: { applicationOptions },
      });
      expect(await screen.findByText(/Pune, Maharashtra/)).toBeInTheDocument();
      expect(screen.getByText('UDYAM-MH-01-0001234')).toBeInTheDocument();
      expect(screen.queryByText('DUMMY')).toBeNull();
    });
  });

  it('a brand and the contacts', () => {
    const brand = partSchema(BRAND_FORM);
    expect(errorsOf(brand.safeParse(brandValues(null)))).toEqual([
      ['name', 'Write the name of the brand.'],
      ['relation', 'Choose one of the two.'],
    ]);
    expect(errorsOf(brand.safeParse({ name: '!!', relation: 'owner' }))).toEqual([
      ['name', expect.stringMatching(/as on the products/)],
    ]);
    const lotus = { name: 'Lotus', relation: 'distributor' } as const;
    expect(sellerBrandSchema.parse(brand.parse(brandValues(lotus)))).toEqual(lotus);

    const contacts = partSchema(CONTACTS_FORM);
    expect(errorsOf(contacts.safeParse(contactsValues(null)))).toHaveLength(5);
    const { value } = whole().contacts;
    expect(sellerContactsSchema.parse(contacts.parse(contactsValues(value)))).toEqual(value);
    const wrong = contactsValues(value);
    expect(
      errorsOf(
        contacts.safeParse({ ...wrong, customerCare: { email: 'care@', phone: '+91 90000' } }),
      ),
    ).toEqual([
      ['customerCare.email', expect.stringMatching(/whole email/)],
      ['customerCare.phone', expect.stringMatching(/10 digits/)],
    ]);
  });

  describe('GST', () => {
    const KERALA = { code: 32, name: 'Kerala', gstCode: '32', warehouse: true };
    const states = [GOA, KERALA, MAHARASHTRA];
    const form = partSchema(gstForm({ states, gstinCheck: 'dummy' }));
    const typed = (kerala: string | null, maharashtra: string | null) => ({
      states: [
        { code: 32, isChosen: kerala !== null, gstin: kerala ?? '' },
        { code: 27, isChosen: maharashtra !== null, gstin: maharashtra ?? '' },
      ],
    });

    it('is of the chosen states alone, each with a dummy number of its own', () => {
      const gstin = makeDummyGstin('27');
      const value = form.parse(typed(null, gstin));
      expect(value).toEqual({ registrations: [{ stateCode: 27, gstin }] });
      expect(sellerGstSchema.parse(value)).toEqual(value);
      expect(errorsOf(form.safeParse(typed(null, null)))).toEqual([
        ['states.0.isChosen', 'Choose at least one state.'],
      ]);
      // The second field of the list, though it is the first of what would be sent.
      expect(errorsOf(form.safeParse(typed(null, '')))).toEqual([
        ['states.1.gstin', 'Write the GSTIN.'],
      ]);
      expect(errorsOf(form.safeParse(typed(null, makeDummyGstin('32'))))).toEqual([
        ['states.1.gstin', 'A GSTIN of this state starts with 27.'],
      ]);
      expect(errorsOf(form.safeParse(typed(null, '27AAPFU0939F1ZV')))).toEqual([
        ['states.1.gstin', 'This looks like a real GSTIN. Use a dummy one.'],
      ]);
    });

    it('a state whose warehouse closed since is still there, to be left out', () => {
      const saved = application({
        gst: { version: 1, value: { registrations: [{ stateCode: 30, gstin: 'x' }] } },
      });
      expect(statesOf({ states }, saved)).toEqual(states);
      expect(statesOf({ states }, application())).toEqual([KERALA, MAHARASHTRA]);
      const goa = { states: [{ code: 30, isChosen: true, gstin: makeDummyGstin('30') }] };
      expect(errorsOf(form.safeParse(goa))).toEqual([
        ['states.0.isChosen', expect.stringMatching(/No warehouse is open/)],
      ]);
    });

    it('the only state there is comes chosen, once', () => {
      expect(gstValues([MAHARASHTRA])(null).states[0]?.isChosen).toBe(true);
      expect(gstValues([KERALA, MAHARASHTRA])(null).states.some((one) => one.isChosen)).toBe(false);
    });
  });
});

const REFUSED = 'This was changed since you opened it. Load it again.';
const saves = (its: Partial<SellerApplication>) => () => Promise.resolve(application(its));

describe('saving a part (D-552 rule 3)', () => {
  it('sends the version it was opened with, says what is left, and saves again from there', async () => {
    const brand = { name: 'Lotus', relation: 'owner' } as const;
    const { fake, user } = openSeller({
      path: '/application/brand',
      replies: { applicationBrand: saves({ version: 2, brand: { version: 1, value: brand } }) },
    });
    await user.click(await screen.findByRole('button', { name: 'Save' }));
    expect(fake.inputs('applicationBrand')).toEqual([]);
    expect(await screen.findAllByText('Write the name of the brand.')).not.toHaveLength(0);
    await user.type(screen.getByRole('textbox', { name: 'Name of the brand' }), 'Lotus');
    await user.click(screen.getByRole('radio', { name: 'We own the brand' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Brand still needs its documents.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(fake.inputs('applicationBrand')).toEqual([
        { body: { version: 0, value: brand } },
        { body: { version: 1, value: brand } },
      ]);
    });
  });

  it('a tab that is behind saves nothing, and loads what the other one saved', async () => {
    const { fake, user } = openSeller({
      path: '/application/brand',
      replies: { applicationBrand: fails(apiError(409, 'CONFLICT', REFUSED)) },
    });
    const name = await screen.findByRole('textbox', { name: 'Name of the brand' });
    await user.type(name, 'Mine');
    await user.click(screen.getByRole('radio', { name: 'We own the brand' }));
    const theirs = application({
      version: 5,
      brand: { version: 1, value: { name: 'Theirs', relation: 'distributor' } },
    });
    fake.reply('application', () =>
      Promise.resolve({ notice: { version: 'v1.0.0', agreed: true }, application: theirs }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(name).toHaveValue('Mine');
    await user.click(screen.getByRole('button', { name: 'Load the new values' }));
    expect(name).toHaveValue('Theirs');
    expect(name).toHaveFocus();
    expect(screen.queryByText(REFUSED)).toBeNull();
  });

  it("puts the server's words under their field, whatever the form calls it", async () => {
    const issues = [
      { path: 'body.value.addressLines.1', message: 'Not this line.' },
      { path: 'body.value.stateCode', message: 'Choose a state from the list.' },
    ];
    const { user } = openSeller({
      path: '/application/business',
      application: whole({ status: 'draft' }),
      replies: {
        applicationBusiness: fails(
          apiError(400, 'VALIDATION_FAILED', 'Some fields are not right.', { details: { issues } }),
        ),
      },
    });
    await screen.findByRole('textbox', { name: 'Name of the business' });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Some fields are not right.')).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Address, second line (optional)' }),
    ).toHaveAccessibleDescription(/Not this line\./);
  });

  it('asks before it is left with what is not saved, and not after', async () => {
    const { user, where } = openSeller({ path: '/application/brand' });
    await user.type(await screen.findByRole('textbox', { name: 'Name of the brand' }), 'L');
    const home = within(screen.getByRole('main')).getByRole('link', { name: 'Home' });
    await user.click(home);
    const question = within(await screen.findByRole('alertdialog'));
    await user.click(question.getByRole('button', { name: 'Stay here' }));
    expect(where()).toBe('/application/brand');
    await user.clear(screen.getByRole('textbox', { name: 'Name of the brand' }));
    await user.click(home);
    await waitFor(() => {
      expect(where()).toBe('/');
    });
  });

  it('the EPR number and the share are asked for only when they count', async () => {
    const { user } = openSeller({ path: '/application/business' });
    await screen.findByRole('radio', { name: 'We are registered' });
    expect(screen.queryByRole('textbox', { name: 'EPR number' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'We are registered' }));
    expect(await screen.findByRole('textbox', { name: 'EPR number' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Yes' }));
    expect(await screen.findByRole('textbox', { name: /in percent$/ })).toBeInTheDocument();
  });

  it('GST fills in a dummy number, and says which certificate a save deletes', async () => {
    const documents = [documentOf({ kind: 'gstCertificate', stateCode: 27 })];
    const { fake, user } = openSeller({
      path: '/application/gst',
      application: application({ documents }),
      replies: { applicationGst: saves({ version: 2, documents }) },
    });
    await user.click(
      await screen.findByRole('button', { name: 'Make a dummy GSTIN of Maharashtra' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(fake.inputs('applicationGst')).toMatchObject([
        { body: { version: 0, value: { registrations: [{ stateCode: 27 }] } } },
      ]);
    });
    await user.click(screen.getByRole('checkbox', { name: 'Maharashtra' }));
    expect(await screen.findByText(/its certificate is deleted/)).toBeInTheDocument();
  });

  it('GST has nothing to fill in while no warehouse is open', async () => {
    openSeller({
      path: '/application/gst',
      replies: {
        applicationOptions: () => Promise.resolve({ states: [GOA], gstinCheck: 'dummy' }),
      },
    });
    expect(await screen.findByText('Beautinique has no warehouse open yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

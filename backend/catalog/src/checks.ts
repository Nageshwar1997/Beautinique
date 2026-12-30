import { validationFailed, type FieldIssue } from '@beautinique/backend-server-kit';
import type { GstinCheck, SellerBusiness, SellerGst } from '@beautinique/shared-contracts';
import { dummyGstinSchema, gstinSchema } from '@beautinique/shared-validators';

import { gstStateCodeOf } from './gst-states.ts';

/** A state of the store, as logistics has it. */
export interface StateOfStore {
  code: number;
  name: string;
  /** It has an open warehouse. */
  warehouse: boolean;
}

/** What the forms' own shapes cannot say (D-552 rules 9 and 10), refused at its field. */
const refuse = (issues: readonly FieldIssue[]): void => {
  if (issues.length > 0) throw validationFailed(issues);
};

const DUMMY_NUMBER = /^DUMMY/;
const isDummy = (number: string | null) => number === null || DUMMY_NUMBER.test(number);

/** A number of a real registration is no more taken than a real GSTIN is (CL-024). */
export function checkBusiness(
  value: SellerBusiness,
  states: readonly StateOfStore[],
  gstinCheck: GstinCheck,
): void {
  const issues: FieldIssue[] = [];
  if (!states.some((state) => state.code === value.stateCode)) {
    issues.push({ path: 'value.stateCode', message: 'Choose a state from the list.' });
  }
  if (!value.relatedParty && value.platformEquityPercent !== 0) {
    issues.push({
      path: 'value.platformEquityPercent',
      message: 'Only a related party has a share here. Leave it at 0.',
    });
  }
  if (gstinCheck === 'dummy') {
    const message = 'Use a dummy number that starts with DUMMY, like DUMMY-12345.';
    if (!isDummy(value.msmeNumber)) issues.push({ path: 'value.msmeNumber', message });
    if (value.epr.kind === 'registered' && !isDummy(value.epr.number)) {
      issues.push({ path: 'value.epr.number', message });
    }
  }
  refuse(issues);
}

export const NO_WAREHOUSE_IN_STATE = 'Beautinique has no open warehouse in this state.';

/** Each GSTIN is of its state, and that state has a warehouse for the seller's stock (D-036). */
export function checkGst(
  value: SellerGst,
  states: readonly StateOfStore[],
  gstinCheck: GstinCheck,
): void {
  const open = new Set(states.filter((state) => state.warehouse).map((state) => state.code));
  const schema = gstinCheck === 'dummy' ? dummyGstinSchema : gstinSchema;
  refuse(
    value.registrations.flatMap(({ stateCode, gstin }, at): FieldIssue[] => {
      const path = `value.registrations.${String(at)}`;
      if (!open.has(stateCode)) {
        return [{ path: `${path}.stateCode`, message: NO_WAREHOUSE_IN_STATE }];
      }
      const parsed = schema.safeParse(gstin);
      if (!parsed.success) {
        return parsed.error.issues.map(({ message }) => ({ path: `${path}.gstin`, message }));
      }
      const code = gstStateCodeOf(stateCode);
      return gstin.startsWith(code)
        ? []
        : [{ path: `${path}.gstin`, message: `A GSTIN of this state starts with ${code}.` }];
    }),
  );
}

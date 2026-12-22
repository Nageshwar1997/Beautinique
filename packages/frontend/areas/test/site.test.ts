import { describe, expect, it } from 'vitest';

import { pincodeNote } from '../src/index.ts';
import { HAVELI, KARAD, MULSHI, placesOf } from './fixtures.ts';

const PUNE = { state: HAVELI.state, district: HAVELI.district };
const OF_HAVELI = { ...PUNE, subDistrict: { code: HAVELI.code, name: HAVELI.name } };
const KHANAPUR = {
  code: 5501,
  name: 'Khanapur',
  district: { code: 550, name: 'Belagavi' },
  state: { code: 29, name: 'Karnataka' },
};

describe("where a hub's and a warehouse's pincode is (D-537 rule 5)", () => {
  it('says nothing of one in its own place', () => {
    expect(pincodeNote(placesOf('411001', HAVELI), 'hub', OF_HAVELI)).toBeNull();
    // A warehouse is of its district: any of its sub-districts will do.
    expect(pincodeNote(placesOf('412108', MULSHI), 'warehouse', PUNE)).toBeNull();
  });

  it("stops one of another state, and names each state it's in", () => {
    expect(pincodeNote(placesOf('590001', KHANAPUR), 'warehouse', PUNE)).toEqual({
      tone: 'error',
      text: '590001 is in Karnataka. The address of this warehouse is in Maharashtra.',
    });
    const goa = { ...KHANAPUR, code: 5601, state: { code: 30, name: 'Goa' } };
    expect(pincodeNote(placesOf('403001', KHANAPUR, goa), 'hub', OF_HAVELI)?.text).toBe(
      '403001 is in Karnataka and Goa. The address of this hub is in Maharashtra.',
    );
  });

  it('warns of another district, another sub-district, and one the data does not have', () => {
    const check = 'Save it only if the address is right.';
    const patan = { ...KARAD, code: 4191, name: 'Patan' };
    // A district is named once, however many of its sub-districts have the pincode.
    expect(pincodeNote(placesOf('415110', KARAD, patan), 'warehouse', PUNE)).toEqual({
      tone: 'warning',
      text: `The data has 415110 in Satara, not in Pune. ${check}`,
    });
    expect(pincodeNote(placesOf('412108', MULSHI), 'hub', OF_HAVELI)).toEqual({
      tone: 'warning',
      text: `The data has 412108 in Mulshi, not in Haveli. ${check}`,
    });
    expect(pincodeNote(placesOf('999999'), 'hub', OF_HAVELI)).toEqual({
      tone: 'warning',
      text: `The data does not say where 999999 is. ${check}`,
    });
  });
});

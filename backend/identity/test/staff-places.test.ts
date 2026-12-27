import { describe, expect, it } from 'vitest';

import type { AreaScope } from '../src/grant-records.ts';
import { createStaffPlaces, PLACES_ASKED, type LogisticsClient } from '../src/staff-places.ts';

const CALL = { actor: undefined, requestId: 'test-places' };
const subDistrict = (code: number): AreaScope => ({ type: 'subDistrict', id: String(code) });

/** The places over a logistics that answers with `answer`, what it was asked and what was logged. */
function places(answer: (code: number) => unknown) {
  const asked: number[][] = [];
  const logged: { fields: Record<string, unknown>; message: string }[] = [];
  const logistics = {
    placesOf: ({ places: page }: { places: { level: string; code: number }[] }) => {
      asked.push(page.map(({ code }) => code));
      return Promise.resolve(page.map(({ code }) => answer(code)));
    },
  } as unknown as LogisticsClient;
  const logger = {
    info: () => undefined,
    warn: (fields: Record<string, unknown>, message: string) => {
      logged.push({ fields, message });
    },
    error: () => undefined,
  };
  return { asked, logged, staffPlaces: createStaffPlaces(logistics, logger) };
}

const haveli = (area: Record<string, string | undefined>) => (code: number) => ({
  level: 'subDistrict',
  code,
  name: 'Haveli',
  within: 'Pune, Maharashtra',
  retired: false,
  area,
});

describe('the places of the staff (D-545)', () => {
  it('asks for each place once, a question for every 200 of them', async () => {
    const { asked, staffPlaces } = places(haveli({}));
    const codes = Array.from({ length: 2 * PLACES_ASKED + 1 }, (_, index) => index + 1);
    const placeOf = await staffPlaces.known([...codes, 1, 2].map(subDistrict), CALL);
    expect(asked).toEqual([codes.slice(0, 200), codes.slice(200, 400), [401]]);
    expect(placeOf(subDistrict(401)).view.name).toBe('Haveli');
  });

  it('asks nothing for no places', async () => {
    const { asked, staffPlaces } = places(haveli({}));
    await staffPlaces.known([], CALL);
    expect(asked).toEqual([]);
  });

  it('gives of an area only the levels that are there', async () => {
    const area = { state: '27', district: '490', subDistrict: undefined };
    const { staffPlaces } = places(haveli(area));
    const known = (await staffPlaces.known([subDistrict(4185)], CALL))(subDistrict(4185));
    // Strictly: a level with no place in it is no level of the area.
    expect(known.area).toStrictEqual({ state: '27', district: '490' });
    const asked = await staffPlaces.forRole('admin', 4185, CALL);
    expect(asked.area).toStrictEqual({ state: '27', district: '490' });
  });

  it('a place that logistics cannot tell of is its code, in itself alone, and that is logged', async () => {
    const { logged, staffPlaces } = places(() => {
      throw new Error('logistics does not answer');
    });
    const failing = staffPlaces.known([subDistrict(4185)], CALL);
    expect((await failing)(subDistrict(4185))).toEqual({
      view: { level: 'subDistrict', code: 4185, name: '4185', within: '' },
      area: { subDistrict: '4185' },
    });
    expect(logged).toEqual([
      {
        fields: { err: expect.any(Error) as unknown, requestId: 'test-places' },
        message: 'The names of the staff’s places could not be read: their codes are shown.',
      },
    ]);
  });
});

import type { Grant } from '@beautinique/backend-server-kit';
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
    const scopes = [...[...codes, 1, 2].map(subDistrict), { type: 'national' as const }];
    const placeOf = await staffPlaces.known(scopes, CALL);
    expect(asked).toEqual([codes.slice(0, 200), codes.slice(200, 400), [401]]);
    expect(placeOf(subDistrict(401)).view?.name).toBe('Haveli');
    // All of India is no place, and is in no area: logistics is not asked about it.
    expect(placeOf({ type: 'national' })).toEqual({ view: null, area: {}, found: true });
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
      found: false,
    });
    // For a decision it is no answer: the question fails.
    await expect(staffPlaces.areaOf(subDistrict(4185), CALL)).rejects.toThrow(
      'logistics does not answer',
    );
    expect(logged).toEqual([
      {
        fields: { err: expect.any(Error) as unknown, requestId: 'test-places' },
        message: 'The names of the staff’s places could not be read: their codes are shown.',
      },
    ]);
  });
});

describe('the staff of an appointer’s own area (D-547 rule 1)', () => {
  type Level = 'state' | 'district' | 'subDistrict';
  const grant = (role: string, type: Level | 'global', id?: number): Grant => ({
    role,
    permission: 'identity.staff.read',
    scope: { type, ...(id === undefined ? {} : { id: String(id) }) },
  });
  /** A logistics with two places of the level inside each place asked for: its code and 1, and 2. */
  function inside() {
    const asked: { level: string; within: { level: string; code: number }[] }[] = [];
    const logistics = {
      placesInside: (question: (typeof asked)[number]) => {
        asked.push(question);
        return Promise.resolve(
          question.within.flatMap(({ code }) =>
            [1, 2].map((one) => ({
              level: question.level,
              code: code * 10 + one,
              name: `Place ${String(code * 10 + one)}`,
              within: '',
              retired: one === 2,
              area: { state: '27' },
              on: one === 1,
            })),
          ),
        );
      },
    } as unknown as LogisticsClient;
    const none = () => undefined;
    const logger = { info: none, warn: none, error: none };
    return { asked, staffPlaces: createStaffPlaces(logistics, logger) };
  }
  const seen = (role: string, type: Level | 'global', id?: number) => ({
    role,
    scope: { type, ...(id === undefined ? {} : { id: String(id) }) },
  });

  it('Master sees everyone, and logistics is not asked', async () => {
    const { asked, staffPlaces } = inside();
    const grants = [grant('stateAdmin', 'state', 27), grant('master', 'global')];
    expect(await staffPlaces.ownStaff(grants, CALL)).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('a State Admin sees Super Admins and their sub-roles in the districts of the state, and no other', async () => {
    const { asked, staffPlaces } = inside();
    const own = await staffPlaces.ownStaff(
      [grant('stateAdmin', 'state', 27), grant('stateAdmin', 'state', 24)],
      CALL,
    );
    expect(asked).toEqual([
      {
        level: 'district',
        within: [
          { level: 'state', code: 27 },
          { level: 'state', code: 24 },
        ],
      },
    ]);
    expect(own?.scopes).toEqual(
      ['271', '272', '241', '242'].map((id) => ({ type: 'district', id })),
    );
    expect(own?.sees(seen('superAdmin', 'district', 271))).toBe(true);
    // A retired district is one still: somebody may have a role there.
    expect(own?.sees(seen('superAdmin', 'district', 242))).toBe(true);
    expect(own?.sees(seen('superAdmin0123456789abcdef01234567', 'district', 271))).toBe(true);
    expect(own?.sees(seen('superAdmin', 'district', 273))).toBe(false);
    // The same code at another level is another place, and another role is not theirs to see.
    expect(own?.sees(seen('superAdmin', 'subDistrict', 271))).toBe(false);
    expect(own?.sees(seen('admin', 'district', 271))).toBe(false);
    expect(own?.sees(seen('master', 'global'))).toBe(false);
  });

  it('a Super Admin sees Admins in the sub-districts; one who appoints nobody sees nobody', async () => {
    const { asked, staffPlaces } = inside();
    const own = await staffPlaces.ownStaff([grant('superAdmin', 'district', 490)], CALL);
    expect(asked).toEqual([{ level: 'subDistrict', within: [{ level: 'district', code: 490 }] }]);
    expect(own?.sees(seen('admin', 'subDistrict', 4901))).toBe(true);
    expect(own?.sees(seen('superAdmin', 'district', 490))).toBe(false);
    asked.length = 0;
    for (const role of ['admin', 'superAdmin0123456789abcdef01234567', 'zoneAdmin']) {
      const nobody = await staffPlaces.ownStaff([grant(role, 'district', 490)], CALL);
      expect(nobody?.scopes, role).toEqual([]);
      expect(nobody?.sees(seen('admin', 'subDistrict', 4901)), role).toBe(false);
    }
    expect(asked).toEqual([]);
  });

  it('the places inside others: a question for every 200, each with its own switch', async () => {
    const { asked, staffPlaces } = inside();
    const within = Array.from({ length: PLACES_ASKED + 1 }, (_, index) => ({
      type: 'district' as const,
      id: String(index + 1),
    }));
    const found = await staffPlaces.inside('subDistrict', within, CALL);
    expect(asked.map((one) => one.within.length)).toEqual([200, 1]);
    expect(found).toHaveLength(402);
    expect(found[1]).toEqual({
      view: { level: 'subDistrict', code: 12, name: 'Place 12', within: '' },
      area: { state: '27' },
      found: true,
      scope: { type: 'subDistrict', id: '12' },
      retired: true,
      on: false,
    });
  });
});

// The one part of the logistics service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { AREA_LEVELS } from '@beautinique/shared-contracts';
import { array, boolean, enum as enumOf, int, strictObject, string } from 'zod';

/** The most places one question asks about: more go in more than one. */
export const PLACES_MAX = 200;

const placeRef = {
  level: enumOf(AREA_LEVELS, 'level is a level of an area.'),
  /** Its LGD code. */
  code: int('code is an LGD code, a whole number.').min(1, 'code is an LGD code of 1 or more.'),
};

const namedPlace = {
  ...placeRef,
  name: string(),
  /** Where it is, by name: "Pune, Maharashtra"; empty for a state. */
  within: string(),
  retired: boolean(),
  /** The place and those above it, each by its code as text: what `authorize` takes. */
  area: strictObject({
    state: string(),
    district: string().optional(),
    subDistrict: string().optional(),
  }),
};

/**
 * The calls other services make on logistics (docs/ARCHITECTURE.md §2.3). `placesOf` is identity's
 * question for the staff's roles of an area (D-545): each place's name, where it is, whether the
 * last import still had it, and the area it is in, as a grant's scope reaches it. A place that the
 * location master never had is not in the answer. `placesInside` is the other way round (D-547):
 * every place of a level in the areas that a State Admin or a Super Admin answers for, each with its
 * own switch. `states` is catalog's, for a seller's application (D-552 rule 10): every state of the
 * last import, by name, and whether it has an open warehouse.
 */
export const logisticsFacade = defineFacade('logistics', {
  placesOf: {
    input: strictObject(
      {
        places: array(
          strictObject(placeRef, 'A place is { level, code }.'),
          'places is a list.',
        ).max(PLACES_MAX, `places has at most ${String(PLACES_MAX)}.`),
      },
      'placesOf takes { places } and nothing else.',
    ),
    output: array(strictObject(namedPlace)),
  },
  placesInside: {
    input: strictObject(
      {
        level: enumOf(['district', 'subDistrict'], 'level is district or subDistrict.'),
        within: array(
          strictObject(
            { ...placeRef, level: enumOf(['state', 'district'], 'level is state or district.') },
            'A place is { level, code }.',
          ),
          'within is a list.',
        ).max(PLACES_MAX, `within has at most ${String(PLACES_MAX)}.`),
      },
      'placesInside takes { level, within } and nothing else.',
    ),
    output: array(strictObject({ ...namedPlace, on: boolean() })),
  },
  states: {
    input: strictObject({}, 'states takes {} and nothing else.'),
    output: array(strictObject({ code: int(), name: string(), warehouse: boolean() })),
  },
});

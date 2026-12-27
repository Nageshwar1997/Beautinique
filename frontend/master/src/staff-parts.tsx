import { toUiError } from '@beautinique/frontend-api-client';
import {
  Alert,
  Button,
  ComboBox,
  FieldRow,
  type ComboBoxProps,
} from '@beautinique/frontend-components';
import { addIstDays } from '@beautinique/shared-clock';
import {
  GRANT_DAYS_MAX,
  type AreaGap,
  type AreaLevel,
  type AreaRole,
} from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState, type ReactNode } from 'react';
import { string } from 'zod';

import type { MasterClient } from './client.ts';
import { day } from './format.ts';
import { useMasterClient } from './master.tsx';
import { ROLE_NAMES } from './role-names.ts';

// What the Staff page's tabs have in common (D-545): the role of a person or an invite, its place
// and its last day.

export type StaffMember = Awaited<ReturnType<MasterClient['staff']>>['staff'][number];
export type StaffGrant = StaffMember['grants'][number];
export type Invite = Awaited<ReturnType<MasterClient['invites']>>['invites'][number];
export type SubRoles = Awaited<ReturnType<MasterClient['subRoles']>>;
export type SubRole = SubRoles['subRoles'][number];
type PlaceView = NonNullable<StaffGrant['place']>;

/** A role that is given in places: a role of an area, or one that Master made under it (D-546). */
export interface PlaceRole {
  /** The role of an area itself, or the one that it is under. */
  base: AreaRole;
  /** The name of one that Master made; `null` for a role of an area. */
  own: string | null;
  /** Master deleted it: who had it keeps it, and gets no other place. */
  deleted: boolean;
}

/** The role that a person or an invite has in places: Master's own is the laptop's alone to give. */
export function placeRoleOf({
  role,
  subRole,
}: Pick<StaffMember, 'role' | 'subRole'>): PlaceRole | null {
  if (subRole !== null && subRole !== undefined) {
    return { base: subRole.base, own: subRole.name, deleted: subRole.deleted };
  }
  return role === null || role === 'master' ? null : { base: role, own: null, deleted: false };
}

/** "State Admin", or the name that Master gave it. */
export const roleName = ({ base, own }: PlaceRole): string => own ?? ROLE_NAMES[base];

/** "a State Admin", "an Admin"; one that Master made is said by its name alone. */
export const aRole = ({ base, own }: PlaceRole): string =>
  own ?? `${base === 'admin' ? 'an' : 'a'} ${ROLE_NAMES[base]}`;

/** "Haveli, Pune, Maharashtra"; Master's place is the whole country. */
export const placeWords = (place: PlaceView | null): string =>
  place === null
    ? 'All of India'
    : [place.name, place.within].filter((part) => part !== '').join(', ');

/** The last day that a role can have, from today in India. */
export const lastDayMax = (today: string): string => addIstDays(today, GRANT_DAYS_MAX);

/** A role's last day in a form: from today to a year away. The server checks it again. */
export const lastDayField = (today: string) =>
  // An emptied date or place is `null`, not '': both get the field's own words.
  string('Choose the last day.')
    .min(1, 'Choose the last day.')
    .refine(
      (value) => value >= today && value <= lastDayMax(today),
      `Choose a day from today to ${day(lastDayMax(today))}.`,
    );

export const placeCodeField = string('Choose the place.').min(1, 'Choose the place.');

/**
 * Reads the whole page again, not the open tab alone: an invite that has gone may be a person now,
 * whose list was read a moment ago, and a role says how many have it. The tab that is not open is
 * read when it opens.
 */
export function useReadPageAgain(): () => Promise<unknown> {
  const client = useMasterClient();
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [client.staff.routeKey, client.invites.routeKey, client.subRoles.routeKey].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

interface Listed {
  code: number;
  name: string;
  gaps: readonly AreaGap[];
}
/** The options of a level: a place that the last import no longer had takes no staff. */
const optionsOf = (places: readonly Listed[] | undefined) =>
  (places ?? [])
    .filter(({ gaps }) => !gaps.includes('retired'))
    .map(({ code, name }) => ({ value: String(code), label: name }));

export type PlaceField = Pick<
  ComboBoxProps,
  'label' | 'placeholder' | 'options' | 'isDisabled' | 'isLoading' | 'isRequired'
>;

/**
 * The place of a role: the places above it chosen one after the other, and the place itself as a
 * field of the form, which `children` makes of the props it is given.
 */
export function PlaceFields({
  level,
  onAbove,
  children,
}: {
  level: AreaLevel;
  /** A place above it is another one now: what was chosen in it has gone. */
  onAbove: () => void;
  children: (field: PlaceField) => ReactNode;
}) {
  const client = useMasterClient();
  const [state, setState] = useState<string | null>(null);
  const [district, setDistrict] = useState<string | null>(null);
  const ofState = level !== 'state' && state !== null;
  const ofDistrict = level === 'subDistrict' && district !== null;
  const states = useQuery(client.areaStates.query());
  const districts = useQuery({
    ...client.areaState.query({ params: { stateCode: state ?? '' } }),
    enabled: ofState,
  });
  const subDistricts = useQuery({
    ...client.areaDistrict.query({ params: { districtCode: district ?? '' } }),
    enabled: ofDistrict,
  });
  const failed = [states, districts, subDistricts].filter((one) => one.isLoadingError);
  const problem = failed[0]?.error ?? null;

  const stateField: PlaceField = {
    label: 'State',
    placeholder: 'Choose a state',
    options: optionsOf(states.data?.items),
    isLoading: states.isPending,
    isRequired: true,
  };
  const districtField: PlaceField = {
    label: 'District',
    placeholder: state === null ? 'Choose a state first' : 'Choose a district',
    options: optionsOf(districts.data?.districts),
    isDisabled: state === null,
    isLoading: ofState && districts.isPending,
    isRequired: true,
  };
  const subDistrictField: PlaceField = {
    label: 'Sub-district',
    placeholder: district === null ? 'Choose a district first' : 'Choose a sub-district',
    options: optionsOf(subDistricts.data?.subDistricts),
    isDisabled: district === null,
    isLoading: ofDistrict && subDistricts.isPending,
    isRequired: true,
  };
  return (
    <div className="flex flex-col gap-3">
      {problem === null ? null : (
        <Alert
          tone="error"
          title="The places did not load"
          action={
            <Button
              variant="secondary"
              size="sm"
              onPress={() => {
                for (const one of failed) void one.refetch();
              }}
            >
              Try again
            </Button>
          }
        >
          {toUiError(problem, client.areaStates.route).message}
        </Alert>
      )}
      <FieldRow className={level === 'state' ? '' : 'sm:grid-cols-2'}>
        {level === 'state' ? (
          children(stateField)
        ) : (
          <ComboBox
            {...stateField}
            value={state}
            onChange={(code) => {
              if (code === state) return;
              setState(code);
              setDistrict(null);
              onAbove();
            }}
          />
        )}
        {level === 'state' ? null : (
          // The districts of another state are another list, with nothing chosen.
          <Fragment key={`districts of ${state ?? 'none'}`}>
            {level === 'district' ? (
              children(districtField)
            ) : (
              <ComboBox
                {...districtField}
                value={district}
                onChange={(code) => {
                  if (code === district) return;
                  setDistrict(code);
                  onAbove();
                }}
              />
            )}
          </Fragment>
        )}
        {level === 'subDistrict' ? (
          <Fragment key={`sub-districts of ${district ?? 'none'}`}>
            {children(subDistrictField)}
          </Fragment>
        ) : null}
      </FieldRow>
    </div>
  );
}

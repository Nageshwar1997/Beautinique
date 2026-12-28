import { toUiError } from '@beautinique/frontend-api-client';
import {
  Alert,
  Button,
  ComboBox,
  FieldRow,
  Skeleton,
  type ComboBoxProps,
} from '@beautinique/frontend-components';
import type { AreaGap, AreaLevel, MyAreas } from '@beautinique/shared-contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Fragment, useState, type ReactNode } from 'react';

import type { PlaceCodes } from './address.ts';
import { useStaffClient } from './provider.tsx';

export type PlaceField = Pick<
  ComboBoxProps,
  'label' | 'placeholder' | 'options' | 'isDisabled' | 'isLoading' | 'isRequired'
>;

export interface PlaceFieldsProps {
  level: AreaLevel;
  /** What is chosen above the place at first. @default nothing */
  start?: PlaceCodes;
  /** A place above it is another one now: what was chosen in it has gone. */
  onAbove: () => void;
  children: (field: PlaceField) => ReactNode;
}

interface Option {
  value: string;
  label: string;
}
interface Listed {
  code: number;
  name: string;
  gaps: readonly AreaGap[];
}
/** The options of a level: a place that the last import no longer had takes no staff. */
const optionsOf = (places: readonly Listed[] | undefined): Option[] =>
  (places ?? [])
    .filter(({ gaps }) => !gaps.includes('retired'))
    .map(({ code, name }) => ({ value: String(code), label: name }));

/** What is chosen of a list: where there is only one to choose, it is. */
const chosenOf = (chosen: string | null, options: readonly Option[]): string | null =>
  chosen ?? (options.length === 1 ? (options[0]?.value ?? null) : null);

function PlacesProblem({ failed }: { failed: readonly UseQueryResult[] }) {
  const client = useStaffClient();
  const [first] = failed;
  if (first === undefined) return null;
  return (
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
      {toUiError(first.error, client.areaStates.route).message}
    </Alert>
  );
}

/** From the states down, for whoever has whole states or all of them. */
function WalkFields({ level, start, onAbove, children }: Required<PlaceFieldsProps>) {
  const client = useStaffClient();
  const [pickedState, setState] = useState(start.state ?? null);
  const [pickedDistrict, setDistrict] = useState(start.district ?? null);
  const states = useQuery(client.areaStates.query());
  const stateOptions = optionsOf(states.data?.items);
  const state = chosenOf(pickedState, stateOptions);
  const ofState = level !== 'state' && state !== null;
  const districts = useQuery({
    ...client.areaState.query({ params: { stateCode: state ?? '' } }),
    enabled: ofState,
  });
  const districtOptions = optionsOf(districts.data?.districts);
  const district = chosenOf(pickedDistrict, districtOptions);
  const ofDistrict = level === 'subDistrict' && district !== null;
  const subDistricts = useQuery({
    ...client.areaDistrict.query({ params: { districtCode: district ?? '' } }),
    enabled: ofDistrict,
  });

  const stateField: PlaceField = {
    label: 'State',
    placeholder: 'Choose a state',
    options: stateOptions,
    isLoading: states.isPending,
    isRequired: true,
  };
  const districtField: PlaceField = {
    label: 'District',
    placeholder: state === null ? 'Choose a state first' : 'Choose a district',
    options: districtOptions,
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
    // Side by side only where a whole placeholder fits: on the page, not in a dialog.
    <div className="@container flex flex-col gap-3">
      <PlacesProblem
        failed={[states, districts, subDistricts].filter((one) => one.isLoadingError)}
      />
      <FieldRow className={level === 'state' ? '' : '@min-[36rem]:grid-cols-2'}>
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

/** From the person's own districts down: a Super Admin gives sub-districts of these alone (D-547). */
function OwnFields({
  own,
  start,
  onAbove,
  children,
}: Required<Omit<PlaceFieldsProps, 'level'>> & { own: MyAreas['subDistricts'] }) {
  const [picked, setDistrict] = useState(start.district ?? null);
  const districtOptions = [
    ...new Map(own.map(({ district }) => [district.code, district])).values(),
  ].map(({ code, name }) => ({ value: String(code), label: name }));
  const district = chosenOf(picked, districtOptions);
  return (
    <div className="@container">
      <FieldRow className="@min-[36rem]:grid-cols-2">
        <ComboBox
          label="District"
          placeholder="Choose a district"
          options={districtOptions}
          isRequired
          value={district}
          onChange={(code) => {
            if (code === district) return;
            setDistrict(code);
            onAbove();
          }}
        />
        <Fragment key={`sub-districts of ${district ?? 'none'}`}>
          {children({
            label: 'Sub-district',
            placeholder: district === null ? 'Choose a district first' : 'Choose a sub-district',
            options: own
              .filter((one) => String(one.district.code) === district)
              .map(({ code, name }) => ({ value: String(code), label: name })),
            isDisabled: district === null,
            isRequired: true,
          })}
        </Fragment>
      </FieldRow>
    </div>
  );
}

const NO_CODES: PlaceCodes = Object.freeze({});

/**
 * The place of a role: the places above it chosen one after the other, and the place itself as a
 * field of the form, which `children` makes of the props it is given. Whoever has whole states
 * walks down from them; a Super Admin's own districts are at hand.
 */
export function PlaceFields({ level, start = NO_CODES, onAbove, children }: PlaceFieldsProps) {
  const client = useStaffClient();
  // Only whoever has less than a state is asked about here, and gives nothing above a sub-district.
  const isOfDistrict = level === 'subDistrict';
  const mine = useQuery({ ...client.myAreas.query(), enabled: isOfDistrict });
  if (isOfDistrict && mine.isLoadingError) return <PlacesProblem failed={[mine]} />;
  if (isOfDistrict && mine.isPending) {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          Loading the places
        </p>
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }
  const own = isOfDistrict && mine.data?.wide === false ? mine.data.subDistricts : null;
  return own === null ? (
    <WalkFields level={level} start={start} onAbove={onAbove}>
      {children}
    </WalkFields>
  ) : (
    <OwnFields own={own} start={start} onAbove={onAbove}>
      {children}
    </OwnFields>
  );
}

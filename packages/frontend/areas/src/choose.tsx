import { toUiError } from '@beautinique/frontend-api-client';
import { ErrorState, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  Badge,
  Link,
  Skeleton,
  TextField,
  useMotionPreset,
} from '@beautinique/frontend-components';
import { ChevronRightIcon, SearchIcon } from '@beautinique/frontend-icons';
import { LGD_CODE, type MyAreas, type StateArea } from '@beautinique/shared-contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { m } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';

import {
  LiveBadge,
  SwitchBadge,
  gapLines,
  ofWords,
  toLookWords,
  type FailedRoute,
} from './parts.tsx';
import { useAreasClient } from './provider.tsx';

// The first page of an app of the areas (D-534 rule 1, D-537 rule 2): the only place of the person
// opens at once; with more, they choose it. A role of a whole state or more walks from the states
// down to the place, and the address keeps each step; with only one state it starts inside it.

/** The address of a sub-district's page. */
export const subDistrictHref = (code: number) => `/sub-districts/${String(code)}`;

/** The address of a district's page. */
export const districtHref = (code: number) => `/districts/${String(code)}`;

/** The address of a state's page, in an app that has one. */
export const stateHref = (code: number) => `/states/${String(code)}`;

/** What the person chooses: Admin's app a sub-district, Super Admin's a district. */
export type ChooseLevel = 'district' | 'subDistrict';

interface Place {
  code: number;
  name: string;
  href: string;
  /** A line under the name. */
  note?: string;
  badges?: ReactNode;
}

/** A row of the list: the whole row is the link. */
function PlaceRow({ place, index }: { place: Place; index: number }) {
  const preset = useMotionPreset();
  return (
    <m.li
      initial={{ opacity: 0, y: preset.rise }}
      // The first screen of rows comes in one after the other; the rest are below it.
      animate={{
        opacity: 1,
        y: 0,
        transition: { ...preset.enter, delay: Math.min(index, 12) * preset.stagger },
      }}
    >
      <Link
        href={place.href}
        variant="quiet"
        className="flex min-h-14 items-center gap-3 rounded-lg px-4 py-3 text-foreground no-underline transition-colors duration-fast data-hovered:bg-neutral-subtle data-hovered:no-underline"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium">{place.name}</span>
          {place.note === undefined ? null : (
            <span className="text-sm text-foreground-muted">{place.note}</span>
          )}
        </span>
        {place.badges}
        <ChevronRightIcon size={20} className="shrink-0 text-foreground-muted" />
      </Link>
    </m.li>
  );
}

/** A list of places with its search: the names that have what is typed. */
function PlaceList({
  what,
  places,
  empty,
}: {
  /** "state", "district" or "sub-district". */
  what: string;
  places: readonly Place[];
  empty: string;
}) {
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown =
    needle === ''
      ? places
      : places.filter((place) =>
          `${place.name} ${place.note ?? ''}`.toLowerCase().includes(needle),
        );
  return (
    <div className="flex flex-col gap-4">
      <TextField
        label={`Find a ${what}`}
        type="search"
        value={search}
        onChange={setSearch}
        startIcon={<SearchIcon size={20} />}
        autoComplete="off"
        className="sm:max-w-96"
      />
      {shown.length === 0 ? (
        <p role="status" className="py-6 text-foreground-muted">
          {places.length === 0 ? empty : `No ${what} has that name.`}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface shadow-sm">
          {shown.map((place, index) => (
            <PlaceRow key={place.code} place={place} index={index} />
          ))}
        </ul>
      )}
    </div>
  );
}

function LoadingRows({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p role="status" className="sr-only">
        {label}
      </p>
      {['a', 'b', 'c', 'd'].map((key) => (
        <Skeleton key={key} shape="block" className="h-14 w-full" />
      ))}
    </div>
  );
}

/** A step of the walk: its rows once they load, which stay when reading them again fails. */
function Step<T>({
  page,
  route,
  what,
  children,
}: {
  page: UseQueryResult<T>;
  route: FailedRoute;
  /** What it reads: "The states". */
  what: string;
  children: (data: T) => ReactNode;
}) {
  if (page.isPending) return <LoadingRows label={`Loading ${what.toLowerCase()}`} />;
  if (page.isLoadingError) {
    return (
      <ErrorState
        error={toUiError(page.error, route)}
        onRetry={() => void page.refetch()}
        className="self-start"
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <ReadProblem page={page} route={route} what={what} />
      {children(page.data)}
    </div>
  );
}

/** The person's only state: undefined with more of them, with none, and until they load. */
function onlyStateOf(states: readonly StateArea[] | undefined) {
  const [only, second] = states ?? [];
  return second === undefined ? only : undefined;
}

/** The choice of a state, or straight to the only one: there is nothing to choose then. */
function StatesStep({
  hrefOf = (code) => `/?state=${String(code)}`,
}: {
  hrefOf?: (code: number) => string;
}) {
  const client = useAreasClient();
  const page = useQuery(client.areaStates.query());
  const only = onlyStateOf(page.data?.items);
  if (only !== undefined) return <Navigate to={hrefOf(only.code)} replace />;
  return (
    <Step page={page} route={client.areaStates.route} what="The states">
      {({ items }) => (
        <PlaceList
          key="states"
          what="state"
          empty="No state yet: the Master imports the location master first."
          places={items.map((state) => ({
            code: state.code,
            name: state.name,
            href: hrefOf(state.code),
            note: `${ofWords(state.districtsOn, state.districts)} districts on`,
            badges: <LiveBadge live={state.live} />,
          }))}
        />
      )}
    </Step>
  );
}

function DistrictsStep({ state, level }: { state: string; level: ChooseLevel }) {
  const client = useAreasClient();
  const page = useQuery(client.areaState.query({ params: { stateCode: state } }));
  return (
    <Step page={page} route={client.areaState.route} what="The districts">
      {({ districts }) => (
        <PlaceList
          key={state}
          what="district"
          empty="This state has no district."
          places={districts.map((district) => ({
            code: district.code,
            name: district.name,
            href:
              level === 'district'
                ? districtHref(district.code)
                : `/?state=${state}&district=${String(district.code)}`,
            note: `${ofWords(district.subDistrictsOn, district.subDistricts)} sub-districts on`,
            badges: <LiveBadge live={district.live} />,
          }))}
        />
      )}
    </Step>
  );
}

function SubDistrictsStep({ district }: { district: string }) {
  const client = useAreasClient();
  const page = useQuery(client.areaDistrict.query({ params: { districtCode: district } }));
  return (
    <Step page={page} route={client.areaDistrict.route} what="The sub-districts">
      {({ subDistricts }) => (
        <PlaceList
          key={district}
          what="sub-district"
          empty="This district has no sub-district."
          places={subDistricts.map((sub) => {
            // How many need a look stands on its own badge.
            const lacks = gapLines(sub).filter(({ gap }) => gap !== 'pincodesToLook');
            return {
              code: sub.code,
              name: sub.name,
              href: subDistrictHref(sub.code),
              note: lacks.length === 0 ? 'Its hub is in' : lacks.map(({ text }) => text).join('. '),
              badges: (
                <span className="flex flex-wrap justify-end gap-1.5">
                  {sub.pincodesToLook === 0 ? null : (
                    <Badge tone="warning">{toLookWords(sub.pincodesToLook)}</Badge>
                  )}
                  <SwitchBadge its={sub.switch} />
                  <LiveBadge live={sub.live} />
                </span>
              ),
            };
          })}
        />
      )}
    </Step>
  );
}

/** Where the walk is, and the way back: "All states" when there are more of them, then the state. */
function Trail({ state, district }: { state: string; district: string | null }) {
  const client = useAreasClient();
  const states = useQuery(client.areaStates.query());
  const isOnly = onlyStateOf(states.data?.items)?.code === Number(state);
  const page = useQuery(client.areaState.query({ params: { stateCode: state } }));
  const stateName = page.data?.state.name ?? 'The state';
  const districtName =
    page.data?.districts.find((one) => String(one.code) === district)?.name ?? 'The district';
  const steps = [
    ...(states.isPending || isOnly ? [] : [{ label: 'All states', href: '/' }]),
    { label: stateName, href: district === null ? null : `/?state=${state}` },
    ...(district === null ? [] : [{ label: districtName, href: null }]),
  ];
  return (
    <nav aria-label="Where you are">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {steps.map((step, index) => (
          <li key={step.href ?? step.label} className="flex items-center gap-2">
            {index === 0 ? null : <ChevronRightIcon size={16} className="text-foreground-muted" />}
            {step.href === null ? (
              <span aria-current="step" className="font-medium">
                {step.label}
              </span>
            ) : (
              <Link href={step.href}>{step.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** From the states down, for a role of a whole state or more. */
function Walk({ level }: { level: ChooseLevel }) {
  const search = new URLSearchParams(useLocation().search);
  const codeOf = (key: string) => {
    const value = search.get(key);
    return value !== null && LGD_CODE.test(value) ? value : null;
  };
  const state = codeOf('state');
  // Choosing a district ends at the districts.
  const district = level === 'district' ? null : codeOf('district');
  if (state === null) return <StatesStep />;
  return (
    <div className="flex flex-col gap-4">
      <Trail state={state} district={district} />
      {district === null ? (
        <DistrictsStep state={state} level={level} />
      ) : (
        <SubDistrictsStep district={district} />
      )}
    </div>
  );
}

type Mine = MyAreas['subDistricts'];

/** The person's own places of a level: a district once, however many of its sub-districts are theirs. */
export function myPlaces(level: ChooseLevel, subDistricts: Mine): Place[] {
  if (level === 'subDistrict') {
    return subDistricts.map((sub) => ({
      code: sub.code,
      name: sub.name,
      href: subDistrictHref(sub.code),
      note: `${sub.district.name}, ${sub.state.name}`,
    }));
  }
  const districts = new Map(subDistricts.map((sub) => [sub.district.code, sub]));
  return [...districts.values()].map(({ district, state }) => ({
    code: district.code,
    name: district.name,
    href: districtHref(district.code),
    note: state.name,
  }));
}

const WORDS = {
  district: {
    what: 'district',
    title: 'Choose a district',
    about: 'Each district has its warehouse, its switch and its sub-districts on one page.',
    mine: 'Your districts',
  },
  subDistrict: {
    what: 'sub-district',
    title: 'Choose a sub-district',
    about: 'Each sub-district has its hub, its switch and its pincodes on one page.',
    mine: 'Your sub-districts',
  },
} as const;

/** The first page: straight to the person's only place, or the choice of one. */
export function Choose({ level }: { level: ChooseLevel }) {
  const client = useAreasClient();
  const page = useQuery(client.myAreas.query());
  const { what, title, about, mine } = WORDS[level];
  if (page.data?.wide === false) {
    const [only, second] = myPlaces(level, page.data.subDistricts);
    if (only !== undefined && second === undefined) return <Navigate to={only.href} replace />;
  }
  return (
    <div className="mx-auto flex w-full max-w-192 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          {title}
        </h1>
        <p className="text-foreground-muted">{about}</p>
      </header>
      <Step page={page} route={client.myAreas.route} what={mine}>
        {({ wide, subDistricts }) =>
          wide ? (
            <Walk level={level} />
          ) : (
            <PlaceList
              what={what}
              empty={`No ${what} is yours yet. Ask the person who invited you.`}
              places={myPlaces(level, subDistricts)}
            />
          )
        }
      </Step>
    </div>
  );
}

/** The state of a role of whole states (D-541 rule 7): the only one at once, or the choice of one. */
export function ChooseState() {
  return (
    <div className="mx-auto flex w-full max-w-192 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Choose a state
        </h1>
        <p className="text-foreground-muted">
          Each state has its districts and its legal checklist on one page.
        </p>
      </header>
      <StatesStep hrefOf={stateHref} />
    </div>
  );
}

/** Back to the choice of a state, only for a person with more than one. */
export function ChooseAnotherState() {
  const client = useAreasClient();
  const page = useQuery(client.areaStates.query());
  if ((page.data?.items.length ?? 0) < 2) return null;
  return (
    <Link href="/states" aria-label="Change the state">
      Change
    </Link>
  );
}

/** Back to the choice, only for a person with more than one place of the level (D-534 rule 1). */
export function ChooseAnother({
  level,
  stateCode,
  districtCode,
}: {
  level: ChooseLevel;
  stateCode: number;
  districtCode: number;
}) {
  const client = useAreasClient();
  const mine = useQuery(client.myAreas.query());
  if (mine.data === undefined) return null;
  const { wide, subDistricts } = mine.data;
  if (!wide && myPlaces(level, subDistricts).length < 2) return null;
  const ofState = `/?state=${String(stateCode)}`;
  const step = level === 'district' ? ofState : `${ofState}&district=${String(districtCode)}`;
  return (
    <Link href={wide ? step : '/'} aria-label={`Change the ${WORDS[level].what}`}>
      Change
    </Link>
  );
}

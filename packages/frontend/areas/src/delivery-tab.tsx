import { ApiError, toUiError } from '@beautinique/frontend-api-client';
import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { useStaffAuth, useStaffSession, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import {
  Alert,
  Badge,
  Button,
  ComboBox,
  FieldRow,
  Link,
  Skeleton,
  useMotionPreset,
} from '@beautinique/frontend-components';
import { ChevronRightIcon } from '@beautinique/frontend-icons';
import {
  logisticsPermissions,
  type AreaGap,
  type DeliveryArea,
  type DeliveryChange,
  type DeliveryLevel,
  type DeliverySetting,
  type DeliverySettings,
  type indiaDeliveryChangeSchema,
} from '@beautinique/shared-contracts';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { m } from 'motion/react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { output } from 'zod';

import type { DeliveryClient } from './client.ts';
import { PromiseLine, sourceWords } from './delivery-card.tsx';
import { ChangeDeliveryDialog } from './delivery-forms.tsx';
import {
  LEVEL_LABELS,
  SETTING_TEXT,
  SINGLE_SETTINGS,
  holidayDayWords,
  isSameArea,
  listOf,
  wordsAbove,
  wordsNow,
  type SingleSetting,
} from './delivery-words.ts';
import { lastChange } from './parts.tsx';

// The delivery settings of India, a state, a district or a sub-district (D-538 rules 1, 2 and 5): each
// setting with the area it comes from, what an order placed now is promised, and one change at a time
// with its reason and a fresh code. The address keeps the place, so a link opens the same one.

const LGD_CODE = /^\d{1,9}$/;

/** The address's keys, the narrowest first: the narrowest one given is the place. */
const KEYS = [
  { level: 'subDistrict', key: 'sub' },
  { level: 'district', key: 'district' },
  { level: 'state', key: 'state' },
] as const;
type Key = (typeof KEYS)[number]['key'];

/** A place by its address: its LGD code as text, none for India. */
interface Place {
  level: DeliveryLevel;
  code: string;
}

const codeIn = (search: URLSearchParams, key: Key): string | null => {
  const code = search.get(key);
  return code !== null && LGD_CODE.test(code) ? code : null;
};

function placeIn(search: URLSearchParams): Place {
  for (const { level, key } of KEYS) {
    const code = codeIn(search, key);
    if (code !== null) return { level, code };
  }
  return { level: 'india', code: '' };
}

/** The page's own address with another place in it; what else it says, like the tab, stays. */
function searchOf(search: URLSearchParams, place: Partial<Record<Key, string>>): string {
  const next = new URLSearchParams(search);
  for (const { key } of KEYS) next.delete(key);
  // The widest first, as a person reads it.
  for (const { key } of [...KEYS].reverse()) {
    const code = place[key];
    if (code !== undefined) next.set(key, code);
  }
  return `?${next.toString()}`;
}

/** The address of an area alone: the page fills in the ones above it once it loads. */
const searchOfArea = (search: URLSearchParams, { level, code }: DeliveryArea) => {
  const key = KEYS.find((one) => one.level === level)?.key;
  return searchOf(search, key === undefined ? {} : { [key]: String(code) });
};

type IndiaChange = output<typeof indiaDeliveryChangeSchema>;

/** India always has a value of every setting, so its page never asks to take one away. */
function ofIndia(change: DeliveryChange): IndiaChange {
  if (change.value === null) throw new RangeError('Nothing is above India.');
  return change as IndiaChange;
}

/** The read and the change of a place, by its level. */
function callsOf(client: DeliveryClient, { level, code }: Place) {
  switch (level) {
    case 'india':
      return {
        read: client.deliveryIndia.query(),
        readRoute: client.deliveryIndia.route,
        changeRoute: client.deliveryIndiaChange.route,
        change: (change: DeliveryChange, version: number, reason: string) =>
          client.deliveryIndiaChange({ body: { change: ofIndia(change), version, reason } }),
      };
    case 'state': {
      const params = { stateCode: code };
      return {
        read: client.deliveryState.query({ params }),
        readRoute: client.deliveryState.route,
        changeRoute: client.deliveryStateChange.route,
        change: (change: DeliveryChange, version: number, reason: string) =>
          client.deliveryStateChange({ params, body: { change, version, reason } }),
      };
    }
    case 'district': {
      const params = { districtCode: code };
      return {
        read: client.deliveryDistrict.query({ params }),
        readRoute: client.deliveryDistrict.route,
        changeRoute: client.deliveryDistrictChange.route,
        change: (change: DeliveryChange, version: number, reason: string) =>
          client.deliveryDistrictChange({ params, body: { change, version, reason } }),
      };
    }
    case 'subDistrict': {
      const params = { subDistrictCode: code };
      return {
        read: client.deliverySubDistrict.query({ params }),
        readRoute: client.deliverySubDistrict.route,
        changeRoute: client.deliverySubDistrictChange.route,
        change: (change: DeliveryChange, version: number, reason: string) =>
          client.deliverySubDistrictChange({ params, body: { change, version, reason } }),
      };
    }
  }
}

const readsOf = (client: DeliveryClient) => [
  client.deliveryIndia,
  client.deliveryState,
  client.deliveryDistrict,
  client.deliverySubDistrict,
];

/** The lists of districts and sub-districts to choose from; the page itself reads the states. */
const placesOf = (client: DeliveryClient) => [client.areaState, client.areaDistrict];

/** Reads routes again. After a change it is every level's: it shows in every level below it. */
function useReadAgain() {
  const queryClient = useQueryClient();
  return async (routes: readonly { routeKey: readonly string[] }[]) => {
    await Promise.all(
      routes.map(({ routeKey }) => queryClient.invalidateQueries({ queryKey: routeKey })),
    );
  };
}

/**
 * For the page's "Refresh": reads the delivery settings and the places to choose from again, and
 * whether they are being read. The states are the page's own to read again.
 */
export function useDeliveryRefresh(client: DeliveryClient): {
  refresh: () => Promise<void>;
  isFetching: boolean;
} {
  const readAgain = useReadAgain();
  const routes = [...readsOf(client), ...placesOf(client)];
  const keys = new Set(routes.map(({ routeKey }) => routeKey.join(' ')));
  const isFetching =
    useIsFetching({ predicate: ({ queryKey }) => keys.has(queryKey.slice(0, 2).join(' ')) }) > 0;
  return { refresh: () => readAgain(routes), isFetching };
}

// --- Choosing the place ---------------------------------------------------------------------------

interface Listed {
  code: number;
  name: string;
  gaps: readonly AreaGap[];
}

/** The options of a level; a place that is gone from the last import shows only where one is on it. */
const optionsOf = (places: readonly Listed[] | undefined, chosen: string | null) =>
  (places ?? [])
    .filter((place) => !place.gaps.includes('retired') || String(place.code) === chosen)
    .map((place) => ({ value: String(place.code), label: place.name }));

function PlacePicker({
  client,
  search,
  settings,
}: {
  client: DeliveryClient;
  search: URLSearchParams;
  /** The place's settings once they load: they say what is above it. */
  settings: DeliverySettings | undefined;
}) {
  const navigate = useNavigate();
  const codeOf = (level: DeliveryLevel, key: Key): string | null => {
    if (settings === undefined) return codeIn(search, key);
    const area = [...settings.above, settings.area].find((one) => one.level === level);
    return area === undefined ? null : String(area.code);
  };
  const state = codeOf('state', 'state');
  const district = codeOf('district', 'district');
  const sub = codeOf('subDistrict', 'sub');
  const states = useQuery(client.areaStates.query());
  const districts = useQuery({
    ...client.areaState.query({ params: { stateCode: state ?? '' } }),
    enabled: state !== null,
  });
  const subDistricts = useQuery({
    ...client.areaDistrict.query({ params: { districtCode: district ?? '' } }),
    enabled: district !== null,
  });
  const go = (place: Partial<Record<Key, string>>) => {
    void navigate({ search: searchOf(search, place) });
  };
  const failed = [states, districts, subDistricts].filter((one) => one.isLoadingError);
  const problem = failed[0]?.error ?? null;
  const ofState = state === null ? {} : { state };
  const ofDistrict = district === null ? ofState : { ...ofState, district };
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
      <FieldRow className="md:grid-cols-3">
        <ComboBox
          label="State"
          placeholder="All of India"
          options={optionsOf(states.data?.items, state)}
          value={state}
          onChange={(code) => {
            if (code !== state) go(code === null ? {} : { state: code });
          }}
          isLoading={states.isPending}
        />
        <ComboBox
          // The districts of another state are another list, with nothing chosen.
          key={`districts of ${state ?? 'none'}`}
          label="District"
          placeholder={state === null ? 'Choose a state first' : 'The whole state'}
          options={optionsOf(districts.data?.districts, district)}
          value={district}
          onChange={(code) => {
            if (code !== district) go(code === null ? ofState : { ...ofState, district: code });
          }}
          isDisabled={state === null}
          isLoading={state !== null && districts.isPending}
        />
        <ComboBox
          key={`sub-districts of ${district ?? 'none'}`}
          label="Sub-district"
          placeholder={district === null ? 'Choose a district first' : 'The whole district'}
          options={optionsOf(subDistricts.data?.subDistricts, sub)}
          value={sub}
          onChange={(code) => {
            if (code !== sub) go(code === null ? ofDistrict : { ...ofDistrict, sub: code });
          }}
          isDisabled={district === null}
          isLoading={district !== null && subDistricts.isPending}
        />
      </FieldRow>
    </div>
  );
}

/** Where the place is, with the way up to each area above it. */
function Trail({ settings, search }: { settings: DeliverySettings; search: URLSearchParams }) {
  if (settings.above.length === 0) return null;
  return (
    <nav aria-label="Areas above">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {settings.above.map((area) => (
          <li key={area.level} className="flex items-center gap-2">
            <Link href={searchOfArea(search, area)}>{area.name}</Link>
            <ChevronRightIcon size={16} className="text-foreground-muted" />
          </li>
        ))}
        <li aria-current="page" className="font-medium">
          {settings.area.name}
        </li>
      </ol>
    </nav>
  );
}

// --- The settings of the place ---------------------------------------------------------------------

function SourceBadge({ from, area }: { from: DeliveryArea; area: DeliveryArea }) {
  return (
    <Badge tone={isSameArea(from, area) ? 'brand' : 'neutral'}>{sourceWords(from, area)}</Badge>
  );
}

function ChangeButton({ setting, onChange }: { setting: DeliverySetting; onChange: () => void }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="mt-auto self-start"
      aria-label={`Change: ${SETTING_TEXT[setting].label}`}
      onPress={onChange}
    >
      Change
    </Button>
  );
}

/** One setting: its value now, whose it is, and what would be in force without its own. */
function SettingCard({
  setting,
  settings,
  index,
  onChange,
}: {
  setting: SingleSetting;
  settings: DeliverySettings;
  index: number;
  /** None for a person who only reads. */
  onChange: ((setting: DeliverySetting) => void) | undefined;
}) {
  const preset = useMotionPreset();
  const { area } = settings;
  const { from, above } = settings[setting];
  const words = wordsNow(settings, setting);
  const { label, about } = SETTING_TEXT[setting];
  return (
    <Card title={label} index={index} aside={<SourceBadge from={from} area={area} />}>
      <div className="flex flex-col gap-1">
        {/* A new value comes in on its own, so the eye finds what changed. */}
        <m.p
          key={words}
          initial={{ opacity: 0, y: preset.rise }}
          animate={{ opacity: 1, y: 0, transition: preset.enter }}
          className="text-lg font-semibold text-balance wrap-anywhere"
        >
          {words}
        </m.p>
        <p className="text-sm text-foreground-muted">{about}</p>
        {above === null || !isSameArea(from, area) ? null : (
          <p className="text-xs text-foreground-muted">
            Without its own: {wordsAbove(settings, setting)}, from {above.from.name}.
          </p>
        )}
      </div>
      {onChange === undefined ? null : (
        <ChangeButton
          setting={setting}
          onChange={() => {
            onChange(setting);
          }}
        />
      )}
    </Card>
  );
}

function HolidaysCard({
  settings,
  index,
  onChange,
}: {
  settings: DeliverySettings;
  index: number;
  onChange: ((setting: DeliverySetting) => void) | undefined;
}) {
  const { holidays, area } = settings;
  const { label, about } = SETTING_TEXT.holidays;
  return (
    <Card title={label} index={index}>
      <p className="text-sm text-foreground-muted">{about}</p>
      {holidays.length === 0 ? (
        <p>No holiday yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {holidays.map((holiday) => (
            <li
              key={`${holiday.date} ${holiday.from.level}`}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"
            >
              <span className="min-w-0 wrap-anywhere">
                <span className="font-medium">{holiday.name}</span>
                <span className="text-foreground-muted">, {holidayDayWords(holiday)}</span>
              </span>
              <SourceBadge from={holiday.from} area={area} />
            </li>
          ))}
        </ul>
      )}
      {onChange === undefined ? null : (
        <ChangeButton
          setting="holidays"
          onChange={() => {
            onChange('holidays');
          }}
        />
      )}
    </Card>
  );
}

/** The areas inside it with settings of their own: a change here does not reach those. */
function BelowCard({
  settings,
  search,
  index,
}: {
  settings: DeliverySettings;
  search: URLSearchParams;
  index: number;
}) {
  const { area, below } = settings;
  if (area.level === 'subDistrict') return null;
  const rest = below.total - below.items.length;
  return (
    <Card title="Areas with their own" index={index}>
      {below.total === 0 ? (
        <p className="text-sm text-foreground-muted">
          No area inside {area.name} has a setting of its own: these are in force in all of it.
        </p>
      ) : (
        <>
          <p className="text-sm text-foreground-muted">
            Their own values stay as they are when {area.name} changes.
          </p>
          <ul className="flex flex-col divide-y divide-border">
            {below.items.map((one) => (
              <li
                key={`${one.area.level} ${String(one.area.code)}`}
                className="flex flex-col gap-0.5 py-2.5"
              >
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <Link href={searchOfArea(search, one.area)}>{one.area.name}</Link>
                  <span className="text-xs text-foreground-muted">
                    {LEVEL_LABELS[one.area.level]}
                  </span>
                </span>
                <span className="text-sm text-foreground-muted">
                  {listOf(one.settings.map((setting) => SETTING_TEXT[setting].label))}
                </span>
              </li>
            ))}
          </ul>
          {rest === 0 ? null : (
            <p className="text-sm text-foreground-muted">And {String(rest)} more.</p>
          )}
        </>
      )}
    </Card>
  );
}

function AreaSettings({
  client,
  place,
  settings,
  search,
}: {
  client: DeliveryClient;
  place: Place;
  settings: DeliverySettings;
  search: URLSearchParams;
}) {
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const self = useStaffSession().session.accountId;
  const queryClient = useQueryClient();
  const readAgain = useReadAgain();
  const canChange = useCan(logisticsPermissions.deliverySettingsChange.name);
  const [changing, setChanging] = useState<DeliverySetting | null>(null);
  const calls = callsOf(client, place);
  const { area } = settings;
  const onChange = canChange ? setChanging : undefined;
  const send = async (change: DeliveryChange, version: number, reason: string) => {
    const { label } = SETTING_TEXT[change.setting];
    const after = await stepUp
      .run(() => calls.change(change, version, reason), `Change “${label}” of ${area.name}`)
      .catch(async (error: unknown) => {
        // Someone else's change came first. The page has it before the dialog can be closed, so a
        // form opened again starts from it.
        if (error instanceof ApiError && error.code === 'LOGISTICS_DELIVERY_CHANGED') {
          await readAgain(readsOf(client));
        }
        throw error;
      });
    // The answer is the page's at once: the dialog closes on it, and does not wait for the reads.
    queryClient.setQueryData(calls.read.queryKey, after);
    void readAgain(readsOf(client));
    toasts.add({
      title: 'Delivery settings changed',
      description:
        change.setting === 'holidays'
          ? `The holidays of ${area.name} are saved.`
          : `${label} in ${area.name}: ${wordsNow(after, change.setting)}.`,
      tone: 'success',
    });
  };
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <Trail settings={settings} search={search} />
        <h3 className="text-xl font-semibold">{area.name}</h3>
        <p className="text-sm text-foreground-muted">
          {settings.changedAt === null
            ? area.level === 'india'
              ? 'The first settings: never changed.'
              : 'No change of its own yet.'
            : `Last change: ${lastChange(
                { on: true, changedAt: settings.changedAt, changedBy: settings.changedBy },
                self,
              )}.`}
        </p>
      </header>
      <PromiseLine promise={settings.promise} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {SINGLE_SETTINGS.map((setting, index) => (
          <SettingCard
            key={setting}
            setting={setting}
            settings={settings}
            index={index}
            onChange={onChange}
          />
        ))}
      </div>
      <HolidaysCard settings={settings} index={SINGLE_SETTINGS.length} onChange={onChange} />
      <BelowCard settings={settings} search={search} index={SINGLE_SETTINGS.length + 1} />
      <ChangeDeliveryDialog
        setting={changing}
        settings={settings}
        route={calls.changeRoute}
        onChange={send}
        onClose={() => {
          setChanging(null);
        }}
      />
    </div>
  );
}

export interface DeliveryTabProps {
  /** The app's own client, made with `DELIVERY_ROUTES` in its routes. */
  client: DeliveryClient;
}

/** The delivery settings of the areas: choose a place, see what is in force there, and change it. */
export function DeliveryTab({ client }: DeliveryTabProps) {
  const search = new URLSearchParams(useLocation().search);
  const place = placeIn(search);
  const calls = callsOf(client, place);
  const page = useQuery(calls.read);
  return (
    <div className="flex flex-col gap-6">
      <PlacePicker client={client} search={search} settings={page.data} />
      <ReadProblem page={page} route={calls.readRoute} what="The delivery settings" />
      {page.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <p role="status" className="sr-only">
            Loading the delivery settings
          </p>
          <Skeleton shape="block" className="h-14 w-full" />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {SINGLE_SETTINGS.map((setting) => (
              <Skeleton key={setting} shape="block" className="h-40 w-full" />
            ))}
          </div>
        </div>
      ) : page.data === undefined ? null : (
        <AreaSettings
          // Another place is another page: its cards come in again, and no dialog stays open.
          key={`${place.level} ${place.code}`}
          client={client}
          place={place}
          settings={page.data}
          search={search}
        />
      )}
    </div>
  );
}

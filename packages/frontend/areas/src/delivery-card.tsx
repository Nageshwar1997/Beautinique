import { toUiError } from '@beautinique/frontend-api-client';
import { Card } from '@beautinique/frontend-app-shell';
import { Alert, Button, Skeleton } from '@beautinique/frontend-components';
import { CalendarIcon } from '@beautinique/frontend-icons';
import type { DeliverySettings } from '@beautinique/shared-contracts';
import type { UseQueryResult } from '@tanstack/react-query';

import {
  SETTING_TEXT,
  SINGLE_SETTINGS,
  holidayDayWords,
  isSameArea,
  promiseWords,
  wordsNow,
} from './delivery-words.ts';
import type { FailedRoute } from './parts.tsx';

// The delivery settings of a place, read only (D-538 rule 1): on the page of a district and of a
// sub-district, for the people who answer for it. Master changes them.

/** What an order placed now is promised, as a line of its own. */
export function PromiseLine({ promise }: Pick<DeliverySettings, 'promise'>) {
  return (
    <p className="flex items-start gap-3 rounded-lg bg-brand-subtle px-4 py-3 text-brand-subtle-foreground">
      <CalendarIcon size={20} className="mt-0.5 shrink-0" />
      <span>{promiseWords(promise)}</span>
    </p>
  );
}

/** "Set here", or the wider area whose value is in force: "From India". */
export const sourceWords = (
  from: DeliverySettings['area'],
  area: Pick<DeliverySettings['area'], 'level' | 'code'>,
) => (isSameArea(from, area) ? 'Set here' : `From ${from.name}`);

function Facts({ settings }: { settings: DeliverySettings }) {
  const { area, holidays } = settings;
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {SINGLE_SETTINGS.map((setting) => (
        <div key={setting} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-sm text-foreground-muted">{SETTING_TEXT[setting].label}</dt>
          <dd className="wrap-anywhere">{wordsNow(settings, setting)}</dd>
          <dd className="text-xs text-foreground-muted">
            {sourceWords(settings[setting].from, area)}
          </dd>
        </div>
      ))}
      <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
        <dt className="text-sm text-foreground-muted">{SETTING_TEXT.holidays.label}</dt>
        {holidays.length === 0 ? <dd>None</dd> : null}
        {holidays.map((holiday) => (
          <dd
            key={`${holiday.date} ${holiday.from.level}`}
            className="flex flex-wrap items-baseline gap-x-2"
          >
            <span className="wrap-anywhere">
              {holiday.name}, {holidayDayWords(holiday)}
            </span>
            <span className="text-xs text-foreground-muted">{sourceWords(holiday.from, area)}</span>
          </dd>
        ))}
      </div>
    </dl>
  );
}

/**
 * A read that failed, with a way to try again. What an earlier read gave stays on the page (DS-6.4),
 * and with it a dialog with typed values (DS-6.11), so the message says that it is from before.
 */
export function ReadProblem({ page, route }: Pick<DeliveryCardProps, 'page' | 'route'>) {
  if (!page.isError) return null;
  const { message } = toUiError(page.error, route);
  return (
    <Alert
      tone="error"
      title={
        page.isLoadingError
          ? 'The delivery settings did not load'
          : 'The delivery settings did not load again'
      }
      action={
        <Button variant="secondary" size="sm" onPress={() => void page.refetch()}>
          Try again
        </Button>
      }
    >
      {page.isLoadingError ? message : `What you see is from before. ${message}`}
    </Alert>
  );
}

export interface DeliveryCardProps {
  /** The read of the place's delivery settings. */
  page: UseQueryResult<DeliverySettings>;
  route: FailedRoute;
  /** Its place on the page, from 0. */
  index: number;
}

/** The delivery settings of a place, each with where it comes from. */
export function DeliveryCard({ page, route, index }: DeliveryCardProps) {
  return (
    <Card title="Delivery" index={index} headingLevel={2}>
      <ReadProblem page={page} route={route} />
      {page.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-3">
          <p role="status" className="sr-only">
            Loading the delivery settings
          </p>
          <Skeleton shape="block" className="h-12 w-full" />
          <Skeleton shape="block" className="h-32 w-full" />
        </div>
      ) : page.data === undefined ? null : (
        <>
          <PromiseLine promise={page.data.promise} />
          <Facts settings={page.data} />
          <p className="text-sm text-foreground-muted">The Master sets these, in the Master app.</p>
        </>
      )}
    </Card>
  );
}

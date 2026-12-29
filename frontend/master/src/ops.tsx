import { NO_WORD_KINDS, outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { ReadProblem } from '@beautinique/frontend-app-shell';
import { useFocusAfterChange } from '@beautinique/frontend-areas';
import { useDashboardAuth, useDashboardSession } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  FieldRow,
  IconButton,
  Link,
  Skeleton,
  cn,
  useMotionPreset,
  type BadgeTone,
} from '@beautinique/frontend-components';
import {
  Form,
  FormError,
  SelectFormField,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { RefreshIcon } from '@beautinique/frontend-icons';
import { InboxRow, type InboxItem } from '@beautinique/frontend-inbox';
import { addIstDays, istDay } from '@beautinique/shared-clock';
import {
  BACKUP_NOTE_MAX,
  BACKUP_STALE_DAYS,
  INBOX_PAGE_MAX,
  gatewayPermissions,
  notifyPermissions,
  type AlertBox,
  type Service,
} from '@beautinique/shared-contracts';
import { useIsFetching, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { m } from 'motion/react';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { strictObject, string } from 'zod';

import { BOXES, boxRoutes, inboxHref } from './boxes.ts';
import type { MasterClient } from './client.ts';
import { at, day, daysBetween, serviceName } from './format.ts';
import { useMasterClient } from './master.tsx';

// The Ops page, Master's first page (D-505 rule 1, D-508): the open alerts, the last 7 days of the
// alerts' own beat (D-526), the server's wakes, the last backup, and each service's daily jobs,
// ticker and stuck work, with a retry for each one.

type OpsStatus = Awaited<ReturnType<MasterClient['opsStatus']>>;
type ServicePart = OpsStatus['services'][number];
type ServiceOps = Extract<ServicePart, { state: 'answered' }>['ops'];
type DeadLetter = ServiceOps['deadLetters']['items'][number];
type FailedTimer = ServiceOps['failedTimers'][number];
type Records = OpsStatus['records'];
type AlertDay = Awaited<ReturnType<MasterClient['alertDays']>>['days'][number];

/** How many open alerts the page lists; the Inbox has the rest. */
const OPEN_ALERTS_SHOWN = 5;

const JOB_STATES: Readonly<Record<string, { label: string; tone: BadgeTone }>> = {
  running: { label: 'Running', tone: 'success' },
  failed: { label: 'Stopped at a failed day', tone: 'error' },
  not_started: { label: 'Not started', tone: 'neutral' },
};

/**
 * Reads again all that the page shows, and the counts of the bell above it: "Refresh", a retry and a
 * written backup day move "As of", so nothing on the page may be older than it says.
 */
function useOpsRefresh() {
  const client = useMasterClient();
  const queryClient = useQueryClient();
  const shown = [client.opsStatus, client.opsInbox, client.securityInbox, client.alertDays];
  const counts = [client.opsUnread, client.securityUnread];
  const keys = new Set(shown.map(({ routeKey }) => routeKey.join(' ')));
  // Not the counts: the bell asks them each minute by itself, and the button would wait with it.
  const isFetching =
    useIsFetching({ predicate: ({ queryKey }) => keys.has(queryKey.slice(0, 2).join(' ')) }) > 0;
  const refresh = () =>
    Promise.all(
      [...shown, ...counts].map(({ routeKey }) =>
        queryClient.invalidateQueries({ queryKey: routeKey }),
      ),
    );
  return { refresh, isFetching };
}

/** A part of the page: a card with its heading, rising in after the one before it. */
function Part({
  id,
  title,
  index,
  aside,
  className,
  children,
}: {
  id: string;
  title: string;
  index: number;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const preset = useMotionPreset();
  return (
    <m.section
      aria-labelledby={id}
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: { ...preset.enter, delay: index * preset.stagger } }}
      className={cn(
        'flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-sm sm:p-6',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={id}
          tabIndex={-1}
          className="rounded-sm text-lg font-semibold focus-visible:focus-ring"
        >
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </m.section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-foreground-muted">{children}</p>;
}

/** The first page of a box's alerts that are not put right yet; asked only of its reader. */
function useOpenAlerts(box: AlertBox, enabled: boolean) {
  const { list } = boxRoutes(useMasterClient(), box);
  return useQuery({ ...list.query({ query: { state: 'open', limit: INBOX_PAGE_MAX } }), enabled });
}

/** The gravest first, and the newest first among the equal. */
const byGravity = (a: InboxItem, b: InboxItem) =>
  (a.alert?.severity ?? 3) - (b.alert?.severity ?? 3) || b.createdAt.localeCompare(a.createdAt);

/**
 * The alerts of every box the person reads that are not put right yet (D-508 rule 4): most grave ones
 * are in Security, so the Ops box alone never says that everything is put right.
 */
function OpenAlerts({ index }: { index: number }) {
  const client = useMasterClient();
  const security = useCan(notifyPermissions.securityInboxRead.name);
  const pages = { ops: useOpenAlerts('ops', true), security: useOpenAlerts('security', security) };
  const boxes = BOXES.filter((box) => box.id === 'ops' || security);
  const items = boxes
    .flatMap((box) => (pages[box.id].data?.items ?? []).map((item) => ({ box, item })))
    .sort((a, b) => byGravity(a.item, b.item));
  const isPending = boxes.some((box) => pages[box.id].isPending);
  // Every open alert is here: each box answered, with no page after its first.
  const isWhole = boxes.every((box) => pages[box.id].data?.next === null);
  const rest = items.length - OPEN_ALERTS_SHOWN;
  return (
    <Part
      id="ops-alerts"
      title="Open alerts"
      index={index}
      aside={
        <Link href={inboxHref(items[0]?.box.id ?? 'ops', true)} variant="standalone">
          Open the Inbox
        </Link>
      }
    >
      {boxes.map((box) => (
        <ReadProblem
          key={box.id}
          page={pages[box.id]}
          route={boxRoutes(client, box.id).list.route}
          what={`The open alerts of the ${box.label} box`}
        />
      ))}
      {items.length > 0 ? (
        <ul className="-mx-2 flex flex-col divide-y divide-border">
          {items.slice(0, OPEN_ALERTS_SHOWN).map(({ box, item }, row) => (
            <InboxRow
              key={item.id}
              item={item}
              index={row}
              {...(security ? { box: box.label } : {})}
            />
          ))}
        </ul>
      ) : isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : isWhole ? (
        <Empty>
          {security ? 'No open alerts. Everything is put right.' : 'No open alerts in the Ops box.'}
        </Empty>
      ) : null}
      {rest > 0 ? (
        <p className="text-sm text-foreground-muted">
          {`And ${String(rest)} ${isWhole ? 'more' : 'or more'} in the Inbox.`}
        </p>
      ) : null}
    </Part>
  );
}

/** A day the alerts went quiet in some way: a summary not in its box, or a device with no test push. */
const quiet = (one: AlertDay) =>
  !one.logsSummary || one.auditSummary === false || one.pushed < one.devices;

function Mark({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <Badge tone={ok ? 'success' : 'error'} dot>
      {children}
    </Badge>
  );
}

function pushText(one: AlertDay): string {
  if (one.devices === 0) return 'No alert device';
  return `Test push ${String(one.pushed)} of ${String(one.devices)}`;
}

/**
 * The "dead man" check of the alerts (docs/OPERATIONS.md §7 rule 9, D-526): the last 7 whole IST
 * days, each with its summaries in their boxes and its daily test push. An alert that never came
 * raises nothing, so a quiet day shows here in red, for the weekly check.
 */
function LastDays({ index }: { index: number }) {
  const client = useMasterClient();
  const preset = useMotionPreset();
  const days = useQuery(client.alertDays.query());
  const missing = days.data?.days.filter(quiet).length ?? 0;
  return (
    <Part
      id="ops-days"
      title="Last 7 days"
      index={index}
      aside={
        days.data === undefined ? null : missing === 0 ? (
          <Badge tone="success" dot>
            Every day there
          </Badge>
        ) : (
          <Badge tone="error" dot>
            {missing === 1 ? '1 quiet day' : `${String(missing)} quiet days`}
          </Badge>
        )
      }
    >
      <p className="text-sm text-foreground-muted">
        Each day&apos;s summaries in their boxes and its daily test push. An alert that never came
        shows only here.
      </p>
      <ReadProblem page={days} route={client.alertDays.route} what="The last 7 days" />
      {days.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : days.data === undefined ? null : (
        <ul className="flex flex-col gap-2">
          {days.data.days.map((one, row) => (
            <m.li
              key={one.day}
              initial={{ opacity: 0, y: preset.rise }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { ...preset.enter, delay: row * preset.stagger },
              }}
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2 text-sm',
                quiet(one) ? 'bg-error-subtle' : 'bg-surface-muted',
              )}
            >
              <span className="min-w-28 font-medium">{day(one.day)}</span>
              <span className="flex flex-wrap items-center gap-2">
                <Mark ok={one.logsSummary}>
                  {one.logsSummary ? 'Logs summary' : 'No logs summary'}
                </Mark>
                {one.auditSummary === null ? null : (
                  <Mark ok={one.auditSummary}>
                    {one.auditSummary ? 'Audit summary' : 'No audit summary'}
                  </Mark>
                )}
                {one.devices === 0 ? (
                  <Badge tone="neutral">{pushText(one)}</Badge>
                ) : (
                  <Mark ok={one.pushed === one.devices}>{pushText(one)}</Mark>
                )}
              </span>
            </m.li>
          ))}
        </ul>
      )}
    </Part>
  );
}

/** The server's wakes of the last day (D-508 rule 1): on Render's free plan it sleeps when idle. */
function Wakes({ records, index }: { records: Records; index: number }) {
  return (
    <Part id="ops-wakes" title="Wakes of the last 24 hours" index={index}>
      {records.state === 'not_answering' ? (
        <Alert tone="warning" title="Logs is not answering">
          The wakes and the last backup show again once it answers.
        </Alert>
      ) : records.wakes.length === 0 ? (
        <Empty>No wake in the last 24 hours.</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {records.wakes.map((wake) => (
            <li
              key={wake.bootedAt}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-surface-muted px-3 py-2 text-sm"
            >
              <span className="font-medium">Woke {at(wake.bootedAt)}</span>
              <span className="text-foreground-muted">
                {wake.sweptAt === null ? 'First pass not done' : `First pass ${at(wake.sweptAt)}`}
              </span>
              <span className="ms-auto font-mono text-xs text-foreground-muted">
                {wake.version}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

/** How far back the form's days go: a backup older than this is red whatever its day. */
const BACKUP_DAYS_SHOWN = 31;

/**
 * The days a backup can be of, today first. A list and not a calendar: the calendar's code would
 * join the first load of every page, past its budget (DS-10.9, D-506).
 */
function backupDays(today: string) {
  return Array.from({ length: BACKUP_DAYS_SHOWN }, (_, back) => {
    const value = addIstDays(today, -back);
    const name = back === 0 ? 'Today, ' : back === 1 ? 'Yesterday, ' : '';
    return { value, label: `${name}${day(value)}` };
  });
}

const backupSchema = (today: string) =>
  strictObject({
    day: string('Choose the day of the backup.')
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the day of the backup.')
      .refine((value) => value <= today, 'The day of a backup is today or before.'),
    note: string()
      .trim()
      .max(BACKUP_NOTE_MAX, `The note is ${String(BACKUP_NOTE_MAX)} characters or less.`),
  });

/** The owner writes the day of the last backup (D-508 rule 3); the gateway audits it. */
function BackupForm({ today, onSaved }: { today: string; onSaved: () => Promise<unknown> }) {
  const client = useMasterClient();
  const { toasts } = useDashboardAuth();
  const form = useZodForm(backupSchema(today), { defaultValues: { day: today, note: '' } });
  return (
    <Form
      form={form}
      aria-label="Write the day of the last backup"
      onSubmit={async (values) => {
        try {
          await client.recordBackup({ body: values });
          await onSaved();
          form.reset({ day: values.day, note: '' });
          toasts.add({ title: 'The backup day is saved', tone: 'success' });
        } catch (error) {
          const failure = toUiError(error, client.recordBackup.route);
          // With no word of the server it may be written all the same: the card says the last one.
          if (NO_WORD_KINDS.has(failure.kind)) void onSaved();
          applyServerErrors(form, {
            message: failure.message,
            fieldErrors: failure.fieldErrors,
            requestId: failure.requestId ?? null,
          });
        }
      }}
    >
      <FormError />
      {/* As wide as its card, which is half the page on a wide screen: the note needs its room. */}
      <div className="@container">
        <FieldRow className="@min-[36rem]:grid-cols-[minmax(0,14rem)_1fr]">
          <SelectFormField
            control={form.control}
            name="day"
            label="Day of the backup"
            options={backupDays(today)}
            isRequired
          />
          <TextFormField
            control={form.control}
            name="note"
            label="Note"
            description="Where it is kept, or what it holds. Optional."
            maxLength={BACKUP_NOTE_MAX}
          />
        </FieldRow>
      </div>
      <SubmitButton variant="primary" className="self-start">
        Save the backup day
      </SubmitButton>
    </Form>
  );
}

/** The last backup's day, red past 8 days (D-323), and the form for the owner. */
function Backup({
  records,
  today,
  index,
  onSaved,
}: {
  records: Records;
  today: string;
  index: number;
  onSaved: () => Promise<unknown>;
}) {
  const canRecord = useCan(gatewayPermissions.backupRecord.name);
  const backup = records.state === 'answered' ? records.backup : null;
  const age = backup === null ? null : daysBetween(backup.day, today);
  const stale = age === null || age > BACKUP_STALE_DAYS;
  return (
    <Part id="ops-backup" title="Last backup" index={index}>
      {records.state === 'not_answering' ? (
        <Empty>Not known while logs is not answering.</Empty>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="flex flex-wrap items-center gap-2">
            <span
              className={cn('text-2xl font-semibold', stale ? 'text-error' : 'text-foreground')}
            >
              {backup === null ? 'None written yet' : day(backup.day)}
            </span>
            {stale ? (
              <Badge tone="error" dot>
                {backup === null
                  ? 'No backup day'
                  : `${String(age)} days ago: more than ${String(BACKUP_STALE_DAYS)}`}
              </Badge>
            ) : (
              <Badge tone="success" dot>
                {age === 0 ? 'Today' : age === 1 ? 'Yesterday' : `${String(age)} days ago`}
              </Badge>
            )}
          </p>
          {backup === null ? null : (
            <p className="text-sm wrap-anywhere text-foreground-muted">
              {backup.note === '' ? 'No note.' : backup.note} Written {at(backup.recordedAt)}.
            </p>
          )}
        </div>
      )}
      {canRecord && records.state === 'answered' ? (
        <BackupForm today={today} onSaved={onSaved} />
      ) : null}
    </Part>
  );
}

/** What a retry is about, for its ConfirmDialog (DS-6.12). */
type Retry =
  | { kind: 'deadLetter'; service: Service; item: DeadLetter }
  | { kind: 'timer'; service: Service; item: FailedTimer };

/** The dialog's title and what the retry does, by name (DS-6.12). */
function retryText(retry: Retry | null): { title: string; body: string } {
  if (retry === null) return { title: 'Retry?', body: '' };
  if (retry.kind === 'timer') {
    return {
      title: `Retry ${retry.item.kind} of ${retry.item.ref}?`,
      body: `${serviceName(retry.service)} runs it once more, and the days after it follow in order.`,
    };
  }
  const { producer, subscriber, type } = retry.item;
  return {
    title: `Retry ${type} for ${serviceName(subscriber)}?`,
    body: `${serviceName(producer)} gives the event to ${serviceName(subscriber)} once more. Its work is done once, however often it comes.`,
  };
}

/** Whether what a retry is about is stuck in its service still; one that was taken has left. */
const isStuck = (retry: Retry, { deadLetters, failedTimers }: ServiceOps) =>
  retry.kind === 'timer'
    ? failedTimers.some(({ kind, ref }) => kind === retry.item.kind && ref === retry.item.ref)
    : deadLetters.items.some(
        ({ eventId, subscriber }) =>
          eventId === retry.item.eventId && subscriber === retry.item.subscriber,
      );

function RetryDialog({
  retry,
  readAgain,
  focusAfter,
  onSent,
  onClose,
}: {
  retry: Retry | null;
  /** Reads the services' parts again, and gives them; `undefined` when they could not be read. */
  readAgain: () => Promise<readonly ServicePart[] | undefined>;
  /** The heading of the card, for when the row has gone. */
  focusAfter: RefObject<HTMLElement | null>;
  /** The answer is there, whatever it says: the page is read again. */
  onSent: () => void;
  onClose: () => void;
}) {
  // The last retry stays on the dialog while it leaves.
  const [last, setLast] = useState(retry);
  if (retry !== null && retry !== last) setLast(retry);
  const text = retryText(last);
  const client = useMasterClient();
  const { toasts } = useDashboardAuth();
  const { refresh } = useOpsRefresh();
  const taken = () => {
    toasts.add({
      title: 'Sent to try again',
      description: 'Its service runs it on its next pass, within a minute.',
      tone: 'success',
    });
  };
  const send = useMutation({
    mutationFn: async (what: Retry) => {
      await (what.kind === 'deadLetter'
        ? client.retryDeadLetter({
            body: {
              producer: what.item.producer,
              eventId: what.item.eventId,
              subscriber: what.item.subscriber,
            },
          })
        : client.retryFailedTimer({
            body: { service: what.service, kind: what.item.kind, ref: what.item.ref },
          }));
    },
    onSuccess: taken,
    onError: async (error, what) => {
      const failure = toUiError(error, client.retryDeadLetter.route);
      const went = await outcomeOf(failure, readAgain, (services) => {
        const part = services.find(({ service }) => service === what.service);
        return part?.state === 'answered' ? !isStuck(what, part.ops) : undefined;
      });
      if (went === 'done') {
        taken();
        return;
      }
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it is tried again' : 'Not tried again',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: async () => {
      onSent();
      onClose();
      await refresh();
    },
  });
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      title={text.title}
      isOpen={retry !== null}
      focusAfter={focusAfter}
      onOpenChange={(open) => {
        if (!open && !send.isPending) onClose();
      }}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close} isDisabled={send.isPending}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isPending={send.isPending}
            onPress={() => {
              if (retry !== null) send.mutate(retry);
            }}
          >
            Retry
          </Button>
        </>
      )}
    >
      <p className="text-sm text-foreground-muted">
        {text.body} The retry is written to the audit trail with your name.
      </p>
    </Dialog>
  );
}

/** One service's part: its ticker, its daily jobs, and what is stuck (D-508 rules 1 and 2). */
function ServiceCard({
  part,
  index,
  onRetry,
}: {
  part: ServicePart;
  index: number;
  onRetry: (retry: Retry) => void;
}) {
  const canRetry = useCan(gatewayPermissions.deadLetterRetry.name);
  const name = serviceName(part.service);
  if (part.state === 'not_answering') {
    return (
      <Part
        id={`ops-${part.service}`}
        title={name}
        index={index}
        aside={
          <Badge tone="error" dot>
            Not answering
          </Badge>
        }
      >
        <Empty>It did not answer within 5 seconds. The rest of the page is as it was asked.</Empty>
      </Part>
    );
  }
  const { ops } = part;
  const stuck = ops.deadLetters.open + ops.failedTimers.length;
  return (
    <Part
      id={`ops-${part.service}`}
      title={name}
      index={index}
      aside={
        stuck === 0 ? (
          <Badge tone="success" dot>
            All clear
          </Badge>
        ) : (
          <Badge tone="warning" dot>
            {stuck} stuck
          </Badge>
        )
      }
    >
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-foreground-muted">Last pass of its ticker</dt>
        <dd className="font-medium">
          {ops.lastSweepAt === null ? 'None yet in this wake' : at(ops.lastSweepAt)}
        </dd>
      </dl>
      {ops.dailyJobs.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Daily jobs</h3>
          <ul className="flex flex-col gap-2">
            {ops.dailyJobs.map((job) => {
              const state = JOB_STATES[job.state] ?? { label: job.state, tone: 'neutral' };
              return (
                <li
                  key={job.kind}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-surface-muted px-3 py-2 text-sm"
                >
                  <span className="font-mono text-xs wrap-anywhere">{job.kind}</span>
                  <span className="text-foreground-muted">
                    {job.lastDoneDay === null
                      ? 'No day done yet'
                      : `Done to ${day(job.lastDoneDay)}`}
                  </span>
                  <Badge tone={state.tone} className="ms-auto">
                    {state.label}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">
          Dead letters{' '}
          <span className="font-normal text-foreground-muted">({ops.deadLetters.open} open)</span>
        </h3>
        {ops.deadLetters.items.length === 0 ? (
          <Empty>None. Every event reached its subscribers.</Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {ops.deadLetters.items.map((item) => (
              <li
                key={`${item.eventId}-${item.subscriber}`}
                className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-medium wrap-anywhere">{item.type}</span>
                  <span className="text-foreground-muted">
                    {serviceName(item.producer)} to {serviceName(item.subscriber)}:{' '}
                    {item.error.type}
                    {item.error.code === null ? '' : ` (${item.error.code})`}, {item.attempts}{' '}
                    tries, failed {at(item.failedAt)}
                  </span>
                </div>
                {canRetry ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="self-start sm:self-center"
                    onPress={() => {
                      onRetry({ kind: 'deadLetter', service: part.service, item });
                    }}
                  >
                    Retry
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      {ops.failedTimers.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Failed timers</h3>
          <ul className="flex flex-col gap-2">
            {ops.failedTimers.map((item) => (
              <li
                key={`${item.kind}-${item.ref}`}
                className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-mono text-xs wrap-anywhere">{item.kind}</span>
                  <span className="text-foreground-muted">
                    {item.ref}: {item.attempts} tries, due {at(item.dueAt)}
                  </span>
                </div>
                {canRetry ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="self-start sm:self-center"
                    onPress={() => {
                      onRetry({ kind: 'timer', service: part.service, item });
                    }}
                  >
                    Retry
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Part>
  );
}

function OpsSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-4 lg:grid-cols-2">
      <p role="status" className="sr-only">
        Loading the ops page
      </p>
      {['a', 'b', 'c', 'd'].map((key) => (
        <Skeleton key={key} shape="block" className="h-40 w-full" />
      ))}
    </div>
  );
}

export function Ops() {
  const client = useMasterClient();
  const { session } = useDashboardSession();
  const alerts = useCan(notifyPermissions.opsInboxRead.name);
  const status = useQuery(client.opsStatus.query());
  const [retry, setRetry] = useState<Retry | null>(null);
  const { refresh, isFetching } = useOpsRefresh();
  const cardTitle = useRef<HTMLElement | null>(null);
  const focusAfterChange = useFocusAfterChange(status.data);
  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
            Ops
          </h1>
          <p className="text-foreground-muted">
            Signed in as <span className="wrap-anywhere text-foreground">{session.email}</span>. The
            session ends by {at(session.endsAt)} at the latest.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-foreground-muted">
          {status.data === undefined ? null : <span>As of {at(status.data.at)}</span>}
          <IconButton
            variant="ghost"
            label="Refresh"
            icon={<RefreshIcon size={20} />}
            isPending={isFetching}
            onPress={() => void refresh()}
          />
        </div>
      </header>
      <ReadProblem page={status} route={client.opsStatus.route} what="The ops page" />
      {status.isPending ? (
        <OpsSkeleton />
      ) : status.data === undefined ? null : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {alerts ? <OpenAlerts index={0} /> : null}
          <Backup
            records={status.data.records}
            today={istDay(new Date(status.data.at))}
            index={1}
            onSaved={refresh}
          />
          {alerts ? <LastDays index={2} /> : null}
          <Wakes records={status.data.records} index={3} />
          {status.data.services.map((part, row) => (
            <ServiceCard
              key={part.service}
              part={part}
              index={4 + row}
              onRetry={(asked) => {
                cardTitle.current = document.getElementById(`ops-${asked.service}`);
                setRetry(asked);
              }}
            />
          ))}
        </div>
      )}
      <RetryDialog
        retry={retry}
        readAgain={async () => {
          const again = await status.refetch();
          return again.isSuccess ? again.data.services : undefined;
        }}
        focusAfter={cardTitle}
        onSent={() => {
          focusAfterChange(() => cardTitle.current);
        }}
        onClose={() => {
          setRetry(null);
        }}
      />
    </div>
  );
}

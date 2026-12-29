import { Choices, ReadProblem, type ReadProblemProps } from '@beautinique/frontend-app-shell';
import { NextPageProblem } from '@beautinique/frontend-areas';
import { usePermissions } from '@beautinique/frontend-authz';
import {
  isStepUpCancelled,
  useDashboardAuth,
  useDashboardSession,
  useStepUp,
} from '@beautinique/frontend-auth-ui';
import {
  Alert,
  Badge,
  Button,
  FieldRow,
  Select,
  Sheet,
  TextArea,
  TextField,
} from '@beautinique/frontend-components';
import {
  DateRangePicker,
  todayInIndia,
  type DateRange,
} from '@beautinique/frontend-components/date-picker';
import { DataTable, ListShortcuts, type DataColumn } from '@beautinique/frontend-data-table';
import { SearchIcon } from '@beautinique/frontend-icons';
import {
  AUDIT_FRESH_DAYS,
  AUDIT_REASON_MAX,
  AUDIT_REASON_MIN,
} from '@beautinique/shared-contracts';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { NavigationType, useLocation, useNavigate, useNavigationType } from 'react-router';

import {
  EntryDetail,
  EventDetail,
  LogDetail,
  ResultBadge,
  type DetailProps,
} from './audit-details.tsx';
import {
  CUSTOM_WINDOW,
  VIEWS,
  auditSearch,
  nearby,
  readQuery,
  statusTone,
  who,
  windowProblem,
  type AuditEntry,
  type AuditView,
  type FilterKey,
  type ReadQuery,
  type RequestLogItem,
  type SecurityEvent,
  type TimeWindow,
  type ViewSpec,
  type WindowPreset,
} from './audit-views.ts';
import { at, day, serviceName, times } from './format.ts';
import { useMasterClient } from './master.tsx';

// The Audit page (D-517): the audit entries, the security events and the request logs as tabs, each
// read with a reason (SR-100) and a fresh code (the step-up), in a window of time or of one request.
// Nothing is read until "Show"; the reason lives only in this page's memory, never in the address
// or the browser's storage, and leaving the page drops it with every list read here.

/** Every query of this page starts with this, so leaving the page drops them all. */
const READ_KEY = 'audit-read';

/** One "Show": the list it reads, its query at the moment of the read, and its reason. */
interface Run {
  /** Random: the history outlives this page's memory, and a count from 1 would name a read twice. */
  n: string;
  view: AuditView;
  ask: (now: Date) => ReadQuery;
  reason: string;
}

/** The next page: its cursor, and the query of the first page, whose window it keeps. */
interface NextPage {
  cursor: string;
  query: ReadQuery;
}

/** A page as read here: the route's page and the query that read it. */
type Asked<P> = P & { asked: ReadQuery };

/** What a history entry of this page carries: its read, and whether the read's form stays. */
interface ReadState {
  auditRun?: string;
  /** The read came from the form, which stays as it is. */
  keepForm?: true;
}

function readStateOf(state: unknown): ReadState {
  return typeof state === 'object' && state !== null ? state : {};
}

/** The window a search asks for: both ends, or a preset that ends when the list is read. */
function windowOf(view: ViewSpec, search: URLSearchParams): TimeWindow | WindowPreset | null {
  const chosen = search.get('window') ?? view.defaultPreset;
  if (chosen === CUSTOM_WINDOW) {
    const window = { from: search.get('from') ?? undefined, to: search.get('to') ?? undefined };
    return windowProblem(view, window) === null ? (window as TimeWindow) : null;
  }
  return view.presets.find((each) => each.id === chosen) ?? view.presets[0] ?? null;
}

function filtersOf(view: ViewSpec, search: URLSearchParams): Partial<Record<FilterKey, string>> {
  const filters: Partial<Record<FilterKey, string>> = {};
  for (const filter of view.filters) {
    const value = search.get(filter.key);
    if (value !== null && value !== '') filters[filter.key] = value;
  }
  return filters;
}

/**
 * Reads one page after another, each with the reason and a fresh code; never on its own. No code
 * given for the first page (Cancel, Escape, a tap outside the dialog): nothing was read, and
 * `onCancel` puts the page back as before "Show", with no message.
 */
function useRead<P extends { next: string | null }>(
  run: Run,
  noun: string,
  call: (query: ReadQuery & { reason: string; cursor?: string }, signal: AbortSignal) => Promise<P>,
  onCancel: () => void,
) {
  const stepUp = useStepUp();
  const { clock } = useDashboardAuth();
  return useInfiniteQuery<
    Asked<P>,
    Error,
    InfiniteData<Asked<P>, NextPage | null>,
    readonly unknown[],
    NextPage | null
  >({
    queryKey: [READ_KEY, run.view, run.n],
    queryFn: async ({ pageParam, signal }) => {
      try {
        return await stepUp.run(async () => {
          // The first page asks at the moment it is read, after the code; the next ones keep its
          // window.
          const query = pageParam?.query ?? run.ask(clock.now());
          const page = await call(
            {
              ...query,
              reason: run.reason,
              ...(pageParam === null ? {} : { cursor: pageParam.cursor }),
            },
            signal,
          );
          return { ...page, asked: query };
        }, `Read the ${noun}`);
      } catch (error) {
        // A next page without a code keeps the rows read so far, and "Load more" asks again.
        if (isStepUpCancelled(error) && pageParam === null) onCancel();
        throw error;
      }
    },
    initialPageParam: null,
    getNextPageParam: (last) =>
      last.next === null ? null : { cursor: last.next, query: last.asked },
    // Every read is an entry of the audit with its reason (D-487): only the person reads again.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}

/** Why a list is not there: its first page failed. A code dialog closed on purpose is no failure. */
function firstPageError(
  page: ReadProblemProps['page'],
  route: ReadProblemProps['route'],
  noun: string,
): { error?: ReactNode } {
  if (!page.isLoadingError || isStepUpCancelled(page.error)) return {};
  return { error: <ReadProblem page={page} route={route} what={`The ${noun}`} /> };
}

/** How many rows are shown, said once a page comes in. */
function ReadCount({
  count,
  more,
  one,
  many,
}: {
  count: number;
  more: boolean;
  one: string;
  many: string;
}) {
  return (
    <p role="status" className="text-sm text-foreground-muted">
      {count === 0 ? '' : `${String(count)} ${count === 1 ? one : many}${more ? ' so far' : ''}.`}
    </p>
  );
}

/** An id or a path in a table's cell: one long word, which may break anywhere. */
function Id({ children }: { children: string }) {
  return <span className="wrap-anywhere">{children}</span>;
}

/** Who did it, on one line: a shortened id would break after its "…", and then anywhere. */
function Who({ children }: { children: string }) {
  return <span className="whitespace-nowrap">{children}</span>;
}

interface ListProps extends Omit<DetailProps, 'self'> {
  run: Run;
  /** The first page's code was not given: the read is dropped. */
  onCancel: () => void;
}

/** The detail of a row in a side sheet; the row stays on it while it leaves. */
function useDetail<T>() {
  const [shown, setShown] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  return {
    shown,
    open: open && shown !== null,
    show: (row: T) => {
      setShown(row);
      setOpen(true);
    },
    setOpen,
  };
}

function EntriesList({ run, onCancel, ...next }: ListProps) {
  const client = useMasterClient();
  const self = useDashboardSession().session.accountId;
  const noun = 'audit entries';
  const pages = useRead(
    run,
    noun,
    (query, signal) => client.auditEntries({ query }, { signal }),
    onCancel,
  );
  const detail = useDetail<AuditEntry>();
  const rows = pages.data?.pages.flatMap((page) => page.items) ?? [];
  // Those of every page: a day whose chunk is broken is named only by the page that reaches it.
  const lost = [...new Set(pages.data?.pages.flatMap((page) => page.lostDays))].sort().reverse();
  const columns: DataColumn<AuditEntry>[] = [
    {
      id: 'action',
      header: 'Action',
      cell: (entry) => <Id>{entry.action}</Id>,
      isRowHeader: true,
    },
    { id: 'service', header: 'Service', cell: (entry) => serviceName(entry.service) },
    {
      id: 'who',
      header: 'Who',
      cell: (entry) => <Who>{who(entry.actor?.accountId, self, 'The system')}</Who>,
    },
    { id: 'result', header: 'Result', cell: (entry) => <ResultBadge result={entry.result} /> },
    {
      id: 'when',
      header: 'When',
      cell: (entry) => at(entry.occurredAt),
      className: 'whitespace-nowrap',
    },
  ];
  return (
    <>
      {lost.length === 0 ? null : (
        <Alert tone="warning" title="Some days are not whole">
          Entries of these days are gone or damaged, so the list misses some:{' '}
          {lost.map((each) => day(each)).join(', ')}.
        </Alert>
      )}
      <DataTable
        label="Audit entries"
        columns={columns}
        rows={rows}
        rowKey={(entry) => entry.id}
        onRowAction={detail.show}
        isLoading={pages.isPending}
        loadingLabel={`Loading the ${noun}`}
        {...firstPageError(pages, client.auditEntries.route, noun)}
        empty="No entries in this window."
        hasMore={pages.hasNextPage}
        isLoadingMore={pages.isFetchingNextPage}
        onLoadMore={() => void pages.fetchNextPage()}
      />
      <NextPageProblem pages={pages} route={client.auditEntries.route} what={`The next ${noun}`} />
      <ReadCount count={rows.length} more={pages.hasNextPage} one="audit entry" many={noun} />
      <Sheet
        title={detail.shown?.action ?? 'Entry'}
        isOpen={detail.open}
        onOpenChange={detail.setOpen}
      >
        {detail.shown === null ? null : <EntryDetail entry={detail.shown} self={self} {...next} />}
      </Sheet>
    </>
  );
}

function EventsList({ run, onCancel, ...next }: ListProps) {
  const client = useMasterClient();
  const self = useDashboardSession().session.accountId;
  const noun = 'security events';
  const pages = useRead(
    run,
    noun,
    (query, signal) => client.securityEvents({ query }, { signal }),
    onCancel,
  );
  const detail = useDetail<SecurityEvent>();
  const rows = pages.data?.pages.flatMap((page) => page.items) ?? [];
  const columns: DataColumn<SecurityEvent>[] = [
    {
      id: 'kind',
      header: 'Kind',
      cell: (event) => <Id>{event.kind}</Id>,
      isRowHeader: true,
    },
    { id: 'count', header: 'How often', cell: (event) => times(event.count) },
    {
      id: 'who',
      header: 'Account',
      cell: (event) => <Who>{who(event.accountId, self, 'No account')}</Who>,
    },
    { id: 'network', header: 'Network', cell: (event) => event.ip ?? 'None', hideOnCard: true },
    {
      id: 'when',
      header: 'Last',
      cell: (event) => at(event.lastAt),
      className: 'whitespace-nowrap',
    },
  ];
  return (
    <>
      <DataTable
        label="Security events"
        columns={columns}
        rows={rows}
        rowKey={(event) => event.id}
        onRowAction={detail.show}
        isLoading={pages.isPending}
        loadingLabel={`Loading the ${noun}`}
        {...firstPageError(pages, client.securityEvents.route, noun)}
        empty="No security events in this window."
        hasMore={pages.hasNextPage}
        isLoadingMore={pages.isFetchingNextPage}
        onLoadMore={() => void pages.fetchNextPage()}
      />
      <NextPageProblem
        pages={pages}
        route={client.securityEvents.route}
        what={`The next ${noun}`}
      />
      <ReadCount count={rows.length} more={pages.hasNextPage} one="security event" many={noun} />
      <Sheet
        title={detail.shown?.kind ?? 'Event'}
        isOpen={detail.open}
        onOpenChange={detail.setOpen}
      >
        {detail.shown === null ? null : <EventDetail event={detail.shown} self={self} {...next} />}
      </Sheet>
    </>
  );
}

/** A line of the logs with its place, since a line has no id of its own. */
interface LogRow {
  key: string;
  item: RequestLogItem;
}

type LineKind = Exclude<RequestLogItem['kind'], 'summary' | 'request'>;

/** The title of a summary of each kind, and the badge of its own lines. */
const SUMMARY_TITLES: Readonly<Record<LineKind, string>> = {
  rejected: 'Rejected',
  wake: 'Wakes',
  ping: 'Pings',
};
const KIND_BADGES: Readonly<Record<LineKind, string>> = {
  rejected: 'Rejected',
  wake: 'Wake',
  ping: 'Ping',
};

function logTitle(item: RequestLogItem): string {
  if (item.kind === 'summary') return `${SUMMARY_TITLES[item.of]}: ${item.route}`;
  return `${item.method} ${item.route}`;
}

function LogStatus({ item }: { item: RequestLogItem }) {
  if (item.kind === 'summary') return <Badge>{times(item.count)}</Badge>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={statusTone(item.status)}>{item.status}</Badge>
      {item.kind === 'request' ? null : <Badge>{KIND_BADGES[item.kind]}</Badge>}
    </span>
  );
}

function LogsList({ run, onCancel, ...next }: ListProps) {
  const client = useMasterClient();
  const self = useDashboardSession().session.accountId;
  const noun = 'request logs';
  const pages = useRead(
    run,
    noun,
    ({ from = '', to = '', ...query }, signal) =>
      client.requestLogs({ query: { ...query, from, to } }, { signal }),
    onCancel,
  );
  const detail = useDetail<RequestLogItem>();
  const rows: LogRow[] =
    pages.data?.pages.flatMap((page, pageIndex) =>
      page.items.map((item, index) => ({ key: `${String(pageIndex)}.${String(index)}`, item })),
    ) ?? [];
  const columns: DataColumn<LogRow>[] = [
    {
      id: 'request',
      header: 'Request',
      cell: (row) => <Id>{logTitle(row.item)}</Id>,
      isRowHeader: true,
    },
    { id: 'status', header: 'Status', cell: (row) => <LogStatus item={row.item} /> },
    {
      id: 'took',
      header: 'Took',
      cell: (row) => (row.item.kind === 'summary' ? 'None' : `${String(row.item.durationMs)} ms`),
      className: 'tabular-nums',
      hideOnCard: true,
    },
    {
      id: 'who',
      header: 'Who',
      cell: (row) =>
        row.item.kind === 'summary' ? (
          <Id>{row.item.network}</Id>
        ) : (
          <Who>{who(row.item.accountId, self, 'Not signed in')}</Who>
        ),
    },
    {
      id: 'when',
      header: 'When',
      cell: (row) => at(row.item.kind === 'summary' ? row.item.lastAt : row.item.at),
      className: 'whitespace-nowrap',
    },
  ];
  return (
    <>
      <DataTable
        label="Request logs"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.key}
        onRowAction={(row) => {
          detail.show(row.item);
        }}
        isLoading={pages.isPending}
        loadingLabel={`Loading the ${noun}`}
        {...firstPageError(pages, client.requestLogs.route, noun)}
        empty="No requests in this window."
        hasMore={pages.hasNextPage}
        isLoadingMore={pages.isFetchingNextPage}
        onLoadMore={() => void pages.fetchNextPage()}
      />
      <NextPageProblem pages={pages} route={client.requestLogs.route} what={`The next ${noun}`} />
      <ReadCount count={rows.length} more={pages.hasNextPage} one="line" many="lines" />
      <Sheet
        title={detail.shown === null ? 'Request' : logTitle(detail.shown)}
        isOpen={detail.open}
        onOpenChange={detail.setOpen}
      >
        {detail.shown === null ? null : <LogDetail item={detail.shown} self={self} {...next} />}
      </Sheet>
    </>
  );
}

interface ReadFormProps {
  view: ViewSpec;
  search: URLSearchParams;
  /** The reason of the reads so far; `null` before the first. */
  reason: string | null;
  editingReason: boolean;
  onChangeReason: () => void;
  /** The first filter, where `/` goes. */
  firstFilter: RefObject<HTMLInputElement | null>;
  onShow: (reason: string, search: URLSearchParams) => void;
}

/** The reason, the window and the filters, and "Show": the only way this page reads. */
function ReadForm({
  view,
  search,
  reason,
  editingReason,
  onChangeReason,
  firstFilter,
  onShow,
}: ReadFormProps) {
  const askReason = reason === null || editingReason;
  const [draft, setDraft] = useState(reason ?? '');
  const [preset, setPreset] = useState(search.get('window') ?? view.defaultPreset);
  const [range, setRange] = useState<DateRange | null>(() => {
    const from = search.get('from');
    const to = search.get('to');
    return from === null || to === null ? null : { start: from, end: to };
  });
  const [filters, setFilters] = useState(() => filtersOf(view, search));
  const [checked, setChecked] = useState(false);
  const custom = preset === CUSTOM_WINDOW;
  const byRequest = view.id === 'entries' && (filters.request ?? '').trim() !== '';
  // For a request id the dates are the person's choice: with none, its last days are searched.
  const noDates = byRequest && range === null;

  const reasonError =
    checked && askReason && draft.trim().length < AUDIT_REASON_MIN
      ? `Write ${String(AUDIT_REASON_MIN)} characters or more.`
      : undefined;
  const rangeProblem =
    custom && !noDates ? windowProblem(view, { from: range?.start, to: range?.end }) : null;
  const rangeError = checked && rangeProblem !== null ? rangeProblem : undefined;

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setChecked(true);
    const nextReason = askReason ? draft.trim() : reason;
    if (nextReason.length < AUDIT_REASON_MIN || rangeProblem !== null) return;
    // The form stays after a read: a problem shows again only at the next "Show".
    setChecked(false);
    // A custom window with no dates does not go along: without them it would read nothing.
    const next = new URLSearchParams({
      view: view.id,
      window: custom && range === null ? view.defaultPreset : preset,
    });
    if (custom && range !== null) {
      next.set('from', range.start);
      next.set('to', range.end);
    }
    for (const filter of view.filters) {
      const value = filters[filter.key]?.trim() ?? '';
      if (value !== '') next.set(filter.key, value);
    }
    onShow(nextReason, next);
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={`Read the ${view.noun}`}
      className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-4 shadow-sm md:p-6"
    >
      {askReason ? (
        <TextArea
          label="Reason"
          description="Why you read this. It is kept with your name in the audit, and stays on this page until you leave it."
          maxLength={AUDIT_REASON_MAX}
          value={draft}
          onChange={setDraft}
          isRequired
          autoFocus={editingReason}
          {...(reasonError === undefined ? {} : { errorMessage: reasonError })}
        />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-surface-muted p-3">
          <p className="min-w-0 text-sm">
            <span className="font-medium">Reason: </span>
            <span className="wrap-anywhere">{reason}</span>
          </p>
          <Button variant="ghost" size="sm" onPress={onChangeReason}>
            Change reason
          </Button>
        </div>
      )}
      <FieldRow className="md:grid-cols-2">
        <Select
          label="Window"
          options={[
            ...view.presets.map((each) => ({ value: each.id, label: each.label })),
            { value: CUSTOM_WINDOW, label: 'Custom' },
          ]}
          value={preset}
          onChange={(value) => {
            if (value !== null) setPreset(value);
          }}
          {...(byRequest
            ? {
                description: `For a request id the last ${String(AUDIT_FRESH_DAYS)} days; choose Custom for older ones.`,
              }
            : {})}
        />
        {custom ? (
          <DateRangePicker
            label="From and to"
            description={`India time; ${view.maxText} at most.`}
            withTime
            maxValue={todayInIndia()}
            value={range}
            onChange={setRange}
            isRequired={!byRequest}
            {...(rangeError === undefined ? {} : { errorMessage: rangeError })}
          />
        ) : null}
      </FieldRow>
      <FieldRow className="md:grid-cols-3">
        {view.filters.map((filter, index) => (
          <TextField
            key={filter.key}
            label={filter.label}
            description={filter.description}
            maxLength={filter.maxLength}
            value={filters[filter.key] ?? ''}
            onChange={(value) => {
              setFilters((current) => ({ ...current, [filter.key]: value }));
            }}
            {...(index === 0 ? { inputRef: firstFilter } : {})}
          />
        ))}
      </FieldRow>
      <Button type="submit" className="self-end" startIcon={<SearchIcon size={20} />}>
        Show
      </Button>
    </form>
  );
}

/** The Audit page: the lists this person reads, as tabs, and the one read of the open tab. */
export function Audit() {
  const permissions = usePermissions();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const search = new URLSearchParams(location.search);
  const views = VIEWS.filter((each) => permissions.can(each.permission));
  const view = views.find((each) => each.id === search.get('view')) ?? views[0];
  const [reason, setReason] = useState<string | null>(null);
  const [editingReason, setEditingReason] = useState(false);
  const [runs, setRuns] = useState<ReadonlyMap<string, Run>>(new Map());
  const firstFilter = useRef<HTMLInputElement>(null);
  const cameBack = useNavigationType() === NavigationType.Pop;
  const state = readStateOf(location.state);
  const run = state.auditRun === undefined ? undefined : runs.get(state.auditRun);

  // Leaving the page drops every list read here; the reason goes with the page's memory.
  useEffect(
    () => () => {
      queryClient.removeQueries({ queryKey: [READ_KEY] });
    },
    [queryClient],
  );

  // A read from the form keeps it as it is; every other step, Back and Forward too, makes it again
  // with the filters of the read it goes to.
  const [form, setForm] = useState({ at: location.key, made: 0 });
  if (form.at !== location.key) {
    const stays = !cameBack && state.keepForm === true;
    setForm({ at: location.key, made: stays ? form.made : form.made + 1 });
  }

  if (view === undefined) return null;

  /** Reads the list a search asks for, as a new step of the history (Back shows the read before). */
  const show = (readReason: string, next: URLSearchParams, keepForm = false) => {
    const nextView = VIEWS.find((each) => each.id === next.get('view')) ?? view;
    const window = windowOf(nextView, next);
    if (window === null) return;
    const n = crypto.randomUUID();
    const filters = filtersOf(nextView, next);
    const ask = (now: Date) => readQuery(nextView, window, filters, now);
    setRuns((current) =>
      new Map(current).set(n, { n, view: nextView.id, ask, reason: readReason }),
    );
    const text = next.toString();
    void navigate(
      { search: `?${text}` },
      {
        state: { auditRun: n, ...(keepForm ? { keepForm } : {}) } satisfies ReadState,
        replace: text === search.toString() && state.auditRun === undefined,
      },
    );
  };

  const details: Omit<DetailProps, 'self'> = {
    onNarrow: (filter) => {
      if (reason === null) return;
      const next = new URLSearchParams(search);
      for (const [key, value] of Object.entries(filter)) next.set(key, value);
      show(reason, next);
    },
    onRequestLogs: (requestId, around) => {
      if (reason === null) return;
      show(reason, auditSearch('requests', nearby(around), { request: requestId }));
    },
  };

  /** No code for a read: it is dropped, and the page is as before "Show" (the reason stays). */
  const drop = () => {
    if (run === undefined) return;
    const n = run.n;
    setRuns((current) => {
      const next = new Map(current);
      next.delete(n);
      return next;
    });
  };

  let list: ReactNode;
  if (run === undefined || run.view !== view.id) {
    list = (
      <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
        Choose the window and press Show. Nothing is read before, and every read is kept in the
        audit with your reason.
      </p>
    );
  } else if (run.view === 'entries') {
    list = <EntriesList key={run.n} run={run} onCancel={drop} {...details} />;
  } else if (run.view === 'security') {
    list = <EventsList key={run.n} run={run} onCancel={drop} {...details} />;
  } else {
    list = <LogsList key={run.n} run={run} onCancel={drop} {...details} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Audit
        </h1>
        <p className="text-foreground-muted">
          Who did what, the security events and the request logs. Each read needs a reason and a
          fresh code, and is itself kept in the audit.
        </p>
      </header>
      {views.length > 1 ? (
        <Choices
          label="Lists"
          items={views.map((each) => ({
            id: each.id,
            label: each.label,
            href: `/audit?view=${each.id}`,
            active: each.id === view.id,
          }))}
        />
      ) : null}
      <section aria-labelledby="audit-list" className="flex flex-col gap-4">
        <h2 id="audit-list" className="sr-only">
          {view.label}
        </h2>
        <ReadForm
          key={`${view.id}:${String(form.made)}`}
          view={view}
          search={search}
          reason={reason}
          editingReason={editingReason}
          onChangeReason={() => {
            setEditingReason(true);
          }}
          firstFilter={firstFilter}
          onShow={(nextReason, next) => {
            setReason(nextReason);
            setEditingReason(false);
            show(nextReason, next, true);
          }}
        />
        {list}
      </section>
      <ListShortcuts searchRef={firstFilter} />
    </div>
  );
}

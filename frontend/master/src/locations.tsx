import { NO_WORD_KINDS, toUiError } from '@beautinique/frontend-api-client';
import { Card, ReadProblem, type ReadProblemProps } from '@beautinique/frontend-app-shell';
import { formatCount } from '@beautinique/frontend-areas';
import {
  isStepUpCancelled,
  useDashboardAuth,
  useDashboardSession,
  useStepUp,
} from '@beautinique/frontend-auth-ui';
import { usePermissions } from '@beautinique/frontend-authz';
import {
  Alert,
  Badge,
  Button,
  ProgressBar,
  Skeleton,
  type BadgeTone,
} from '@beautinique/frontend-components';
import {
  LOCATION_ROW_KINDS,
  locationDigest,
  locationFileSchema,
  logisticsPermissions,
  splitLocationFile,
  type AreaLevel,
  type LocationDryRun,
  type LocationImport,
  type LocationImportStatus,
  type LocationPart,
  type LocationRowKind,
  type LocationSummary,
} from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { who } from './audit-views.ts';
import { at, day } from './format.ts';
import { useMasterClient } from './master.tsx';

// The Locations page (D-528 rule 5): the location master as it is, and its import from the file
// that the laptop's `npm run location:prepare` makes: the file in parts, its dry run, then its
// apply with a fresh code. One import is open at a time; the page picks up the one that is.

const KIND_NAMES: Readonly<Record<LocationRowKind, string>> = {
  states: 'States',
  districts: 'Districts',
  subDistricts: 'Sub-districts',
  pincodes: 'Pincodes',
};

const LEVEL_NAMES: Readonly<Record<AreaLevel, string>> = {
  state: 'State',
  district: 'District',
  subDistrict: 'Sub-district',
};

const STATUS: Readonly<Record<LocationImportStatus, { label: string; tone: BadgeTone }>> = {
  uploading: { label: 'Sending', tone: 'info' },
  checking: { label: 'Checking', tone: 'info' },
  ready: { label: 'Ready to apply', tone: 'brand' },
  rejected: { label: 'Has errors', tone: 'error' },
  applying: { label: 'Applying', tone: 'info' },
  applied: { label: 'Applied', tone: 'success' },
  failed: { label: 'Stopped', tone: 'error' },
  cancelled: { label: 'Closed', tone: 'neutral' },
};

/** The statuses of an import that this page still works on. */
const OPEN: ReadonlySet<LocationImportStatus> = new Set([
  'checking',
  'ready',
  'rejected',
  'applying',
  'failed',
]);
/** The statuses that change by themselves: the page asks again until they end. */
const MOVING: ReadonlySet<LocationImportStatus> = new Set(['checking', 'applying']);
const POLL_MS = 2_000;

/** What the page is doing with a file before the server has it all. */
type Upload =
  | { stage: 'idle' }
  | { stage: 'reading' }
  | { stage: 'sending'; done: number; total: number }
  | { stage: 'failed'; message: string; resume: (() => void) | null };

function StatusBadge({ status }: { status: LocationImportStatus }) {
  const { label, tone } = STATUS[status];
  return (
    <Badge tone={tone} dot>
      {label}
    </Badge>
  );
}

/** A number with its name, as the cards show them. */
function Figure({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border p-3">
      <dt className="text-sm text-foreground-muted">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{formatCount(value)}</dd>
      {hint === undefined ? null : <dd className="text-xs text-foreground-muted">{hint}</dd>}
    </div>
  );
}

/** The location master as it is: its last import, and its counts. */
function MasterCard({ summary }: { summary: LocationSummary }) {
  const self = useDashboardSession().session.accountId;
  const { lastImport, counts } = summary;
  return (
    <Card id="locations-master" title="Location master" index={0}>
      <p className="text-sm text-foreground-muted">
        {lastImport === null
          ? 'No import yet: the shop has no states, districts or pincodes to deliver to.'
          : `LGD download of ${day(lastImport.downloadedOn)}, applied ${at(lastImport.appliedAt)} by ${who(lastImport.appliedBy, self, 'an account')}.`}
      </p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Figure label="States" value={counts.states} />
        <Figure label="Districts" value={counts.districts} />
        <Figure label="Sub-districts" value={counts.subDistricts} />
        <Figure label="Pincodes" value={counts.pincodes} />
        <Figure label="No mapping" value={counts.unmapped} hint="No sub-district in LGD" />
        <Figure label="Needs a look" value={counts.review} hint="More than one sub-district" />
      </dl>
    </Card>
  );
}

/** The places in use that the file moves, or does not have: for the owner to know before the apply. */
function PlacesInUse({ inUse }: { inUse: NonNullable<LocationDryRun['inUse']> }) {
  const total = inUse.missing + inUse.moved;
  const { places } = inUse;
  return (
    <Alert
      tone="warning"
      title={
        total === 1
          ? '1 place in use moves or is not in the file'
          : `${formatCount(total)} places in use move or are not in the file`
      }
    >
      <p>
        Each has an open hub or warehouse, or a switch that is on. One that moves takes them along,
        and gets orders only while its new district and state are on. One that is not in the file is
        retired, and no pincode goes to it.
        {places.length < total ? ` The first ${formatCount(places.length)}:` : ''}
      </p>
      <ul className="mt-2 flex flex-col gap-1">
        {places.map((place) => (
          <li key={`${place.level}:${String(place.code)}`}>
            {LEVEL_NAMES[place.level]} {place.name}
            {place.before === '' ? '' : ` (${place.before})`}:{' '}
            {place.now === null ? 'not in the file' : `moves to ${place.now}`}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

/** The dry run: what the file would change, kind by kind, and what to look at. */
function DryRunResult({ dryRun }: { dryRun: LocationDryRun }) {
  const notes: string[] = [];
  if (dryRun.primaryDiffers > 0) {
    notes.push(
      `${formatCount(dryRun.primaryDiffers)} pincodes have an Admin's primary sub-district that differs from the data's. The Admin's stays while the file has that sub-district in the same state.`,
    );
  }
  if (dryRun.unmapped > 0)
    notes.push(`${formatCount(dryRun.unmapped)} pincodes have no sub-district: no mapping.`);
  if (dryRun.review > 0) {
    notes.push(
      `${formatCount(dryRun.review)} pincodes have more than one sub-district: they need a look in Admin.`,
    );
  }
  if (dryRun.twoStates > 0)
    notes.push(`${formatCount(dryRun.twoStates)} pincodes are in two states.`);
  return (
    <div className="flex flex-col gap-4">
      {dryRun.inUse === undefined ? null : <PlacesInUse inUse={dryRun.inUse} />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-120 text-sm">
          <caption className="sr-only">What the import changes</caption>
          <thead>
            <tr className="border-b border-border text-start text-foreground-muted">
              <th scope="col" className="py-2 pe-4 text-start font-medium">
                Kind
              </th>
              {['New', 'Changed', 'Same', 'Not in the file'].map((name) => (
                <th key={name} scope="col" className="px-2 py-2 text-end font-medium">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LOCATION_ROW_KINDS.map((kind) => {
              const row = dryRun[kind];
              return (
                <tr key={kind} className="border-b border-border last:border-b-0">
                  <th scope="row" className="py-2 pe-4 text-start font-medium">
                    {KIND_NAMES[kind]}
                  </th>
                  {[row.added, row.changed, row.same, row.missing].map((value, index) => (
                    <td key={String(index)} className="px-2 py-2 text-end tabular-nums">
                      {formatCount(value)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-foreground-muted">
        A record not in the file is not deleted: it is marked retired, and an import that has it
        again brings it back.
      </p>
      {notes.length === 0 ? null : (
        <ul className="flex list-disc flex-col gap-1 ps-5 text-sm">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {dryRun.invalid === 0 ? null : (
        <Alert tone="error" title={`${formatCount(dryRun.invalid)} errors: nothing can be applied`}>
          <p>
            Make the file again with npm run location:prepare, then import it. The first{' '}
            {formatCount(dryRun.errors.length)}:
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {dryRun.errors.map((error, index) => (
              <li key={String(index)} className="tabular-nums">
                {KIND_NAMES[error.kind]}
                {error.key === '' ? '' : ` ${error.key}`}: {error.message}
              </li>
            ))}
          </ul>
        </Alert>
      )}
    </div>
  );
}

/** The file chooser: a button that opens the browser's own picker of a JSON file. */
function ChooseFile({
  label,
  isDisabled,
  onFile,
}: {
  label: string;
  isDisabled: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file !== undefined) onFile(file);
        }}
      />
      <Button
        variant="primary"
        isDisabled={isDisabled}
        onPress={() => {
          input.current?.click();
        }}
      >
        {label}
      </Button>
    </>
  );
}

/** The import: choosing the file, its parts going, its dry run, its apply. */
function ImportCard({
  isOpen,
  page,
  onOpen,
}: {
  /** The page has an import to work on; `page` is the read of it. */
  isOpen: boolean;
  page: ReadProblemProps['page'] & { data: LocationImport | undefined };
  onOpen: (id: string) => void;
}) {
  const client = useMasterClient();
  const open = isOpen ? page.data : undefined;
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const queryClient = useQueryClient();
  const permissions = usePermissions();
  const canImport = permissions.can(logisticsPermissions.locationImport.name);
  const canApply = permissions.can(logisticsPermissions.locationApply.name);
  const [upload, setUpload] = useState<Upload>({ stage: 'idle' });
  const [applyError, setApplyError] = useState<{ title: string; message: string } | null>(null);
  const [applying, setApplying] = useState(false);

  const refresh = async (importId: string) => {
    await queryClient.invalidateQueries({ queryKey: client.locationImport.routeKey });
    await queryClient.invalidateQueries({ queryKey: client.locationImports.routeKey });
    onOpen(importId);
  };

  /**
   * The import as the server has it now, or `undefined`: a check or an apply whose answer was lost
   * may have been taken, and then a second one is refused.
   */
  const readAgain = async (importId: string) => {
    const query = client.locationImport.query({ params: { importId } });
    await queryClient.cancelQueries({ queryKey: query.queryKey });
    return queryClient.query({ ...query, staleTime: 0 }).catch(() => undefined);
  };

  async function send(importId: string, parts: readonly LocationPart[], from: number) {
    for (let index = from; index < parts.length; index += 1) {
      setUpload({ stage: 'sending', done: index, total: parts.length });
      try {
        await client.locationImportPart({
          params: { importId, part: String(index + 1) },
          body: { part: parts[index] as LocationPart },
        });
      } catch (error) {
        setUpload({
          stage: 'failed',
          message: toUiError(error, client.locationImportPart.route).message,
          // Sending a part again is safe: the rest go on from the one that failed.
          resume: () => void send(importId, parts, index),
        });
        return;
      }
    }
    setUpload({ stage: 'sending', done: parts.length, total: parts.length });
    try {
      await client.locationImportCheck({ params: { importId } });
      setUpload({ stage: 'idle' });
      await refresh(importId);
    } catch (error) {
      const now = await readAgain(importId);
      if (now !== undefined && now.status !== 'uploading') {
        setUpload({ stage: 'idle' });
        await refresh(importId);
        return;
      }
      setUpload({
        stage: 'failed',
        message: toUiError(error, client.locationImportCheck.route).message,
        resume: () => void send(importId, parts, parts.length),
      });
    }
  }

  async function start(file: File) {
    setApplyError(null);
    setUpload({ stage: 'reading' });
    let text: unknown;
    try {
      text = JSON.parse(await file.text());
    } catch {
      setUpload({ stage: 'failed', message: `${file.name} is not a JSON file.`, resume: null });
      return;
    }
    const parsed = locationFileSchema.safeParse(text);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setUpload({
        stage: 'failed',
        message: `${file.name} is not a file of npm run location:prepare${issue === undefined ? '' : `: ${issue.message}`}`,
        resume: null,
      });
      return;
    }
    const locationFile = parsed.data;
    const parts = splitLocationFile(locationFile);
    const digest = await locationDigest(parts);
    try {
      const created = await client.locationImportCreate({
        body: {
          format: locationFile.format,
          downloadedOn: locationFile.downloadedOn,
          digest,
          parts: parts.length,
          counts: {
            states: locationFile.states.length,
            districts: locationFile.districts.length,
            subDistricts: locationFile.subDistricts.length,
            pincodes: locationFile.pincodes.length,
          },
        },
      });
      onOpen(created.id);
      await send(created.id, parts, 0);
    } catch (error) {
      setUpload({
        stage: 'failed',
        message: toUiError(error, client.locationImportCreate.route).message,
        resume: null,
      });
      // With no answer it may have been made all the same, and it closes the one that is open.
      void queryClient.invalidateQueries({ queryKey: client.locationImport.routeKey });
    }
  }

  async function apply(current: LocationImport) {
    setApplyError(null);
    // A wrong file chosen before it is over.
    setUpload({ stage: 'idle' });
    setApplying(true);
    try {
      const moved = await stepUp.run(
        () =>
          client.locationImportApply({
            params: { importId: current.id },
            body: { digest: current.digest },
          }),
        'Apply the location import',
      );
      // The page shows the apply moving at once, however quick its job is.
      queryClient.setQueryData(
        client.locationImport.key({ params: { importId: current.id } }),
        moved,
      );
      await refresh(current.id);
    } catch (error) {
      // No code given: nothing was applied, and the import stays as it was, with no message.
      if (isStepUpCancelled(error)) return;
      const { kind, message } = toUiError(error, client.locationImportApply.route);
      const now = await readAgain(current.id);
      // Another status than before: the apply was taken, and the page shows how it goes.
      if (now !== undefined && now.status !== current.status) return;
      setApplyError({
        title:
          now === undefined && NO_WORD_KINDS.has(kind)
            ? 'Not known whether it was applied'
            : 'Not applied',
        message,
      });
    } finally {
      setApplying(false);
    }
  }

  // The same import seen before with another status: the recent imports read it again, so the list
  // never keeps an old status (a dry run that ended, an apply that stopped). An apply that ends: the
  // master's card reads its new counts, and a toast says so once; a quick job may end before a read
  // saw it move.
  const openId = open?.id;
  const status = open?.status;
  const seen = useRef({ id: openId, status });
  useEffect(() => {
    const before = seen.current;
    if (before.id === openId && before.status !== undefined && before.status !== status) {
      void queryClient.invalidateQueries({ queryKey: client.locationImports.routeKey });
      if (status === 'applied') {
        toasts.add({ title: 'Location master updated', tone: 'success' });
        void queryClient.invalidateQueries({ queryKey: client.location.routeKey });
      }
    }
    seen.current = { id: openId, status };
  }, [openId, status, toasts, queryClient, client]);

  const busy = upload.stage === 'reading' || upload.stage === 'sending' || applying;
  const working = open !== undefined && OPEN.has(open.status);
  // A file that did not go at all leaves the open import as it was: it stays, with its Apply.
  const refused = upload.stage === 'failed' && upload.resume === null;
  const settled = upload.stage === 'idle' || refused;
  // An import is open, but what it is has not come: a new file would close it unseen.
  const unread = isOpen && open === undefined && settled;
  const failed =
    upload.stage === 'failed' ? (
      <Alert
        tone="error"
        title="The file did not go"
        action={
          upload.resume === null ? undefined : (
            <Button variant="secondary" size="sm" onPress={upload.resume}>
              Try again
            </Button>
          )
        }
      >
        {upload.message}
      </Alert>
    ) : null;
  let body: ReactNode;
  if (upload.stage === 'reading') {
    body = <ProgressBar label="Reading the file" isIndeterminate />;
  } else if (upload.stage === 'sending') {
    body = (
      <ProgressBar
        label={`Sending part ${String(Math.min(upload.done + 1, upload.total))} of ${String(upload.total)}`}
        value={upload.done}
        maxValue={upload.total}
      />
    );
  } else if (!settled) {
    body = null;
  } else if (unread) {
    body = page.isError ? null : (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          Loading the open import
        </p>
        <Skeleton shape="block" className="h-24 w-full" />
      </div>
    );
  } else if (open === undefined || !working) {
    body = (
      <p className="text-sm text-foreground-muted">
        Make the file on the laptop with npm run location:prepare from LGD&apos;s download, then
        choose it here. It goes in parts, then a dry run shows what it would change; nothing changes
        until you apply it.
      </p>
    );
  } else {
    body = <OpenImport current={open} />;
  }

  return (
    <Card
      id="locations-import"
      title="Import"
      index={1}
      aside={working && settled ? <StatusBadge status={open.status} /> : null}
    >
      <ReadProblem page={page} route={client.locationImport.route} what="The open import" />
      {failed}
      {body}
      {applyError === null ? null : (
        <Alert tone="error" title={applyError.title}>
          {applyError.message}
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        {working && settled && (open.status === 'ready' || open.status === 'failed') && canApply ? (
          <Button
            variant={open.status === 'failed' ? 'secondary' : 'primary'}
            isPending={applying}
            onPress={() => void apply(open)}
          >
            {open.status === 'failed' ? 'Try again' : 'Apply'}
          </Button>
        ) : null}
        {canImport && !unread && open?.status !== 'applying' && open?.status !== 'checking' ? (
          <ChooseFile
            label={working ? 'Choose another file' : 'Choose the file'}
            isDisabled={busy}
            onFile={(file) => void start(file)}
          />
        ) : null}
      </div>
    </Card>
  );
}

/** An import the server has: its check, its dry run, its apply. */
function OpenImport({ current }: { current: LocationImport }) {
  const lgd = `LGD download of ${day(current.downloadedOn)}, ${formatCount(current.counts.pincodes)} pincodes.`;
  switch (current.status) {
    case 'checking':
      return (
        <>
          <p className="text-sm text-foreground-muted">{lgd}</p>
          <ProgressBar label="Checking the file" isIndeterminate />
        </>
      );
    case 'applying': {
      const progress = current.progress ?? { done: 0, total: 0 };
      return (
        <>
          <p className="text-sm text-foreground-muted">
            {lgd} Only the records that change are written, a few at a time, so the shop stays
            quick. You may leave this page.
          </p>
          {progress.total === 0 ? (
            <ProgressBar label="Applying" isIndeterminate />
          ) : (
            <ProgressBar
              label={`Applying: ${formatCount(progress.done)} of ${formatCount(progress.total)} records`}
              value={progress.done}
              maxValue={progress.total}
            />
          )}
        </>
      );
    }
    case 'failed':
      return (
        <>
          <Alert tone="error" title="The apply stopped before its end">
            What it wrote stays. Try again: it writes only what is still different, with a fresh
            code.
          </Alert>
          {current.dryRun === null ? null : <DryRunResult dryRun={current.dryRun} />}
        </>
      );
    default:
      return (
        <>
          <p className="text-sm text-foreground-muted">
            {lgd}{' '}
            {current.status === 'ready'
              ? 'The dry run found no error. Apply it within 24 hours, with a fresh code.'
              : ''}
          </p>
          {current.dryRun === null ? null : <DryRunResult dryRun={current.dryRun} />}
        </>
      );
  }
}

/** The last imports, the newest first. */
function RecentImports({ items }: { items: readonly LocationImport[] }) {
  const self = useDashboardSession().session.accountId;
  return (
    <Card id="locations-recent" title="Recent imports" index={2}>
      {items.length === 0 ? (
        <p className="text-sm text-foreground-muted">No import yet.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 border-t border-border py-3 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="font-medium">LGD download of {day(item.downloadedOn)}</p>
                <p className="text-xs text-foreground-muted">
                  Started {at(item.createdAt)} by {who(item.createdBy, self, 'an account')}
                  {item.appliedAt === null ? '' : `, applied ${at(item.appliedAt)}`}
                </p>
              </div>
              <StatusBadge status={item.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function LocationsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        Loading the location master
      </p>
      {['a', 'b'].map((key) => (
        <Skeleton key={key} shape="block" className="h-40 w-full" />
      ))}
    </div>
  );
}

/** The Locations page: the location master, its import, and the last imports. */
export function Locations() {
  const client = useMasterClient();
  const summary = useQuery(client.location.query());
  const list = useQuery(client.locationImports.query());
  // The import this page works on: the one it started, or the newest still open.
  const [chosen, setChosen] = useState<string | null>(null);
  const newest = list.data?.items[0];
  const openId = chosen ?? (newest !== undefined && OPEN.has(newest.status) ? newest.id : null);
  const current = useQuery({
    ...client.locationImport.query({ params: { importId: openId ?? '' } }),
    enabled: openId !== null,
    refetchInterval: (query) => {
      const data = query.state.data as LocationImport | undefined;
      return data !== undefined && MOVING.has(data.status) ? POLL_MS : false;
    },
  });
  // The page is made of both reads: one message for them, and "Try again" asks both.
  const page = {
    isError: summary.isError || list.isError,
    isLoadingError: summary.isLoadingError || list.isLoadingError,
    error: summary.error ?? list.error,
    refetch: () => Promise.all([summary.refetch(), list.refetch()]),
  };
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Locations
        </h1>
        <p className="text-foreground-muted">
          India&apos;s states, districts, sub-districts and pincodes, from the Local Government
          Directory. Every delivery area is made of them.
        </p>
      </header>
      {summary.isPending || list.isPending ? (
        <LocationsSkeleton />
      ) : (
        <>
          <ReadProblem page={page} route={client.location.route} what="The location master" />
          {summary.data === undefined || list.data === undefined ? null : (
            <>
              <MasterCard summary={summary.data} />
              <ImportCard isOpen={openId !== null} page={current} onOpen={setChosen} />
              <RecentImports items={list.data.items} />
            </>
          )}
        </>
      )}
    </div>
  );
}

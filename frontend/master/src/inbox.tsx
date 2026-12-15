import { toUiError } from '@beautinique/frontend-api-client';
import { useCan, usePermissions } from '@beautinique/frontend-authz';
import {
  Alert,
  Badge,
  Button,
  Link,
  Sheet,
  Skeleton,
  cn,
  useMotionPreset,
} from '@beautinique/frontend-components';
import { notifyPermissions, type AlertBox } from '@beautinique/shared-contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { m } from 'motion/react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { AlertDeviceCard } from './alert-device.tsx';
import { BOXES, SEVERITY_TONES, boxRoutes, inboxHref, type Box, type InboxItem } from './boxes.ts';
import { at, times } from './format.ts';
import { useMasterClient } from './master.tsx';

// The Inbox (D-508 rule 4): the owner's Ops and Security boxes as tabs, each "All" or "Open", both
// in the address (DS-5.6). A row opens its detail in a side sheet and is read from then on.

/** "Severity 1", in its colour. */
export function SeverityBadge({ severity }: { severity: 1 | 2 | 3 }) {
  return (
    <Badge tone={SEVERITY_TONES[severity]} dot>
      Severity {severity}
    </Badge>
  );
}

/** What a row says under its title: how often, when last, and whether it is put right. */
function AlertFacts({ item }: { item: InboxItem }) {
  const { alert } = item;
  if (alert === null) return <span>{at(item.createdAt)}</span>;
  return (
    <>
      <span>
        {times(alert.count)}, last {at(alert.lastAt)}
      </span>
      {alert.resolvedAt === null ? null : <Badge tone="success">Resolved</Badge>}
    </>
  );
}

export interface AlertRowProps {
  item: InboxItem;
  index: number;
  /** Opens the row's detail; without it the row is plain text. */
  onOpen?: (item: InboxItem) => void;
}

/** One alert of a box, as the Inbox and the Ops page list it. */
export function AlertRow({ item, index, onOpen }: AlertRowProps) {
  const preset = useMotionPreset();
  const content = (
    <>
      <span className="flex flex-wrap items-center gap-2">
        {item.alert === null ? null : <SeverityBadge severity={item.alert.severity} />}
        <span className={cn('wrap-anywhere', item.read ? 'font-medium' : 'font-semibold')}>
          {item.title}
        </span>
        {item.read ? null : <span className="sr-only">(unread)</span>}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-sm text-foreground-muted">
        <AlertFacts item={item} />
      </span>
    </>
  );
  return (
    <m.li
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: { ...preset.enter, delay: index * preset.stagger } }}
      className="relative"
    >
      {item.read ? null : (
        <span
          aria-hidden="true"
          className="absolute inset-s-1.5 top-1/2 size-2 -translate-y-1/2 rounded-full bg-brand"
        />
      )}
      {onOpen === undefined ? (
        <div className="flex flex-col gap-1 py-3 ps-5 pe-3">{content}</div>
      ) : (
        <button
          type="button"
          onClick={() => {
            onOpen(item);
          }}
          className="flex min-h-11 w-full flex-col items-start gap-1 rounded-lg py-3 ps-5 pe-3 text-start transition-colors hover:bg-surface-muted focus-visible:focus-ring"
        >
          {content}
        </button>
      )}
    </m.li>
  );
}

/** The detail of an alert: what happened, how often, and whether it is put right. */
function ItemSheet({
  item,
  isOpen,
  onClose,
}: {
  item: InboxItem | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      title={item?.title ?? 'Alert'}
      isOpen={isOpen && item !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {item === null ? null : (
        <div className="flex flex-col gap-5">
          {item.alert === null ? null : <SeverityBadge severity={item.alert.severity} />}
          <p className="whitespace-pre-line wrap-anywhere">{item.body}</p>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-foreground-muted">First</dt>
            <dd className="font-medium">{at(item.createdAt)}</dd>
            {item.alert === null ? null : (
              <>
                <dt className="text-foreground-muted">Last</dt>
                <dd className="font-medium">{at(item.alert.lastAt)}</dd>
                <dt className="text-foreground-muted">How often</dt>
                <dd className="font-medium">{times(item.alert.count)}</dd>
                <dt className="text-foreground-muted">Put right</dt>
                <dd className="font-medium">
                  {item.alert.resolvedAt === null ? 'Not yet' : at(item.alert.resolvedAt)}
                </dd>
              </>
            )}
          </dl>
        </div>
      )}
    </Sheet>
  );
}

/** The tabs and the filter: links, so the address keeps them and Back goes back (DS-5.6). */
function Choices({
  label,
  items,
}: {
  label: string;
  items: { id: string; label: string; href: string; active: boolean; count?: number }[];
}) {
  const preset = useMotionPreset();
  return (
    <nav aria-label={label}>
      <ul className="inline-flex gap-1 rounded-xl bg-surface-muted p-1">
        {items.map((item) => (
          <li key={item.id} className="relative">
            {item.active ? (
              <m.span
                layoutId={`${label}-active`}
                transition={preset.layout}
                aria-hidden="true"
                className="absolute inset-0 rounded-lg bg-surface shadow-sm"
              />
            ) : null}
            <Link
              href={item.href}
              variant="quiet"
              {...(item.active ? { 'aria-current': 'page' as const } : {})}
              className={cn(
                'relative inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium',
                item.active ? 'text-foreground' : 'text-foreground-muted',
              )}
            >
              {item.label}
              {item.count === undefined || item.count === 0 ? null : (
                <Badge tone="brand">
                  {item.count}
                  <span className="sr-only"> unread</span>
                </Badge>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A box's unread count, for its tab and the header's bell. */
export function useUnread(box: AlertBox, enabled: boolean, poll = false) {
  const client = useMasterClient();
  return useQuery({
    ...boxRoutes(client, box).unread.query(),
    enabled,
    // The bell asks again every minute while the tab is seen (D-508 rule 4); a hidden tab waits.
    ...(poll ? { refetchInterval: 60_000 } : {}),
  });
}

function BoxList({ box, open }: { box: Box; open: boolean }) {
  const client = useMasterClient();
  const queryClient = useQueryClient();
  const routes = boxRoutes(client, box.id);
  // The item stays on the sheet while it leaves.
  const [shown, setShown] = useState<InboxItem | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filter = open ? { state: 'open' as const } : {};
  const pages = useInfiniteQuery({
    // Its own key: a plain query of the same route keeps a page, not a list of pages.
    queryKey: [...routes.list.key({ query: filter }), 'pages'],
    queryFn: (context) =>
      routes.list(
        {
          query: {
            ...filter,
            ...(context.pageParam === null ? {} : { cursor: context.pageParam }),
          },
        },
        {
          signal: context.signal,
          // Asked again with an answer on the screen (an invalidation): not the person's own act.
          background:
            context.pageParam === null &&
            context.client.getQueryState(context.queryKey)?.data !== undefined,
        },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  });
  const read = useMutation({
    ...routes.read.mutation(),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: routes.unread.routeKey }),
        queryClient.invalidateQueries({ queryKey: routes.list.routeKey }),
      ]),
  });

  if (pages.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p role="status" className="sr-only">
          Loading the {box.label} box
        </p>
        {['a', 'b', 'c'].map((key) => (
          <Skeleton key={key} className="h-14 w-full" />
        ))}
      </div>
    );
  }
  if (pages.isError) {
    const error = toUiError(pages.error, routes.list.route);
    return (
      <Alert
        tone="error"
        title={`The ${box.label} box did not load`}
        action={
          <Button variant="secondary" size="sm" onPress={() => void pages.refetch()}>
            Try again
          </Button>
        }
      >
        {error.message}
      </Alert>
    );
  }
  const items = pages.data.pages.flatMap((page) => page.items);
  return (
    <>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
          {open ? 'No open alerts. Everything here is put right.' : 'Nothing here yet.'}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface shadow-sm">
          {items.map((item, index) => (
            <AlertRow
              key={item.id}
              item={item}
              index={index % 50}
              onOpen={(opened) => {
                setShown(opened);
                setSheetOpen(true);
                if (!opened.read) read.mutate({ params: { id: opened.id } });
              }}
            />
          ))}
        </ul>
      )}
      {pages.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          isPending={pages.isFetchingNextPage}
          onPress={() => void pages.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}
      <ItemSheet
        item={shown}
        isOpen={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
        }}
      />
    </>
  );
}

/** The Inbox page: the boxes the person reads, and this device's alerts above them. */
export function Inbox() {
  const permissions = usePermissions();
  const [search] = useSearchParams();
  const boxes = BOXES.filter((box) => permissions.can(box.permission));
  const box = boxes.find((each) => each.id === search.get('box')) ?? boxes[0];
  const open = search.get('state') === 'open';
  const ops = useUnread(
    'ops',
    boxes.some((each) => each.id === 'ops'),
  );
  const security = useUnread(
    'security',
    boxes.some((each) => each.id === 'security'),
  );
  const unread: Record<AlertBox, number | undefined> = {
    ops: ops.data?.unread,
    security: security.data?.unread,
  };
  const devices = useCan(notifyPermissions.alertDeviceManage.name);
  return (
    <div className="mx-auto flex w-full max-w-224 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Inbox
        </h1>
        <p className="text-foreground-muted">
          The alerts of the system, the most severe first to see. A row you open is read.
        </p>
      </header>
      {devices ? <AlertDeviceCard /> : null}
      {box === undefined ? null : (
        <section aria-labelledby="inbox-box" className="flex flex-col gap-4">
          <h2 id="inbox-box" className="sr-only">
            {box.label} box
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Choices
              label="Boxes"
              items={boxes.map((each) => {
                const count = unread[each.id];
                return {
                  id: each.id,
                  label: each.label,
                  href: inboxHref(each.id, open),
                  active: each.id === box.id,
                  ...(count === undefined ? {} : { count }),
                };
              })}
            />
            <Choices
              label="Filter"
              items={[
                { id: 'all', label: 'All', href: inboxHref(box.id, false), active: !open },
                { id: 'open', label: 'Open', href: inboxHref(box.id, true), active: open },
              ]}
            />
          </div>
          <BoxList key={`${box.id}-${String(open)}`} box={box} open={open} />
        </section>
      )}
    </div>
  );
}

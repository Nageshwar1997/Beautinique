import { Choices } from '@beautinique/frontend-app-shell';
import { IconButton, Skeleton } from '@beautinique/frontend-components';
import { RefreshIcon } from '@beautinique/frontend-icons';
import { useIsFetching, type QueryKey } from '@tanstack/react-query';
import { useRef, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'react-router';

import { STAFF_PATH } from './address.ts';

// What every Staff page looks like: that of the staff's apps (D-545), and a seller's own (D-554).

export interface StaffView {
  /** The tab in the address: `/staff?view=<id>`. */
  id: string;
  label: string;
  /** What it reads, for the page's "Refresh". */
  routeKey: QueryKey;
  /** `part` is the tab itself: the focus comes here when a button goes with its change (DS-8.4). */
  show: (part: RefObject<HTMLElement | null>) => ReactNode;
}

export interface StaffFrameProps {
  /** A line under the title: whom the page has in this app. */
  about: string;
  /** The tabs; the first is the page's own address. */
  views: readonly [StaffView, ...StaffView[]];
  /** Reads the whole page again. */
  refresh: () => Promise<unknown>;
}

/** The title, the tabs, which are in the address (DS-5.6), "Refresh", and the open tab. */
export function StaffFrame({ about, views, refresh }: StaffFrameProps) {
  const asked = new URLSearchParams(useLocation().search).get('view');
  const part = useRef<HTMLElement>(null);
  const [first] = views;
  const view = views.find(({ id }) => id === asked) ?? first;
  const isFetching = useIsFetching({ queryKey: view.routeKey }) > 0;
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Staff
        </h1>
        <p className="text-foreground-muted">
          {about} Every change needs a fresh code and is kept in the audit trail.
        </p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choices
          label="Staff"
          items={views.map((each) => ({
            id: each.id,
            label: each.label,
            href: each === first ? STAFF_PATH : `${STAFF_PATH}?view=${each.id}`,
            active: each === view,
          }))}
        />
        <IconButton
          variant="ghost"
          label="Refresh"
          icon={<RefreshIcon size={20} />}
          isPending={isFetching}
          onPress={() => void refresh()}
        />
      </div>
      <section
        ref={part}
        aria-labelledby="staff-view"
        tabIndex={-1}
        className="flex flex-col gap-4 rounded-xl focus-visible:focus-ring"
      >
        <h2 id="staff-view" className="sr-only">
          {view.label}
        </h2>
        {view.show(part)}
      </section>
    </div>
  );
}

/** The shape of a list of cards while its first read is on the way. */
export const ListLoading = ({ children }: { children: string }) => (
  <div aria-busy="true" className="grid gap-4 lg:grid-cols-2">
    <p role="status" className="sr-only">
      {children}
    </p>
    <Skeleton className="h-48 w-full" />
    <Skeleton className="h-48 w-full" />
  </div>
);

/** A list with nothing in it, and what to do about that. */
export const EmptyNote = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
    {children}
  </p>
);

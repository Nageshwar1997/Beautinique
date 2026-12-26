import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { LiveBadge, SwitchBadge, formatCount } from '@beautinique/frontend-areas';
import { Button, Sheet, Skeleton } from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import {
  WAITLIST_RECENT_DAYS,
  type WaitlistPincode,
  type WaitlistSummary,
} from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { PlaceNote } from './area-parts.tsx';
import { useMasterClient } from './master.tsx';

// The waitlist of the pincodes not served yet (D-541 rule 4): where people wait, the most waited
// first, with what each district still needs, so the owner can see what to open next. Counts only:
// no person is shown, and nothing here tells the owner to open a place.

type WaitedDistrict = WaitlistSummary['districts'][number];

const countOf = (count: number, one: string, many: string) =>
  `${formatCount(count)} ${count === 1 ? one : many}`;
const people = (count: number) => countOf(count, 'person', 'people');
const pincodes = (count: number) => countOf(count, 'pincode', 'pincodes');
const recentWords = (count: number) =>
  `${formatCount(count)} new in the last ${String(WAITLIST_RECENT_DAYS)} days`;

function Pincodes({ items, label }: { items: readonly WaitlistPincode[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2 text-sm">
      {items.map((item) => (
        <li key={item.pincode} className="rounded-md border border-border px-2 py-1">
          <span className="font-medium tabular-nums">{item.pincode}</span>{' '}
          <span className="text-foreground-muted">{people(item.people)}</span>
        </li>
      ))}
    </ul>
  );
}

/** A district's waitlist, in the side sheet: its sub-districts people wait for, with the pincodes. */
function WaitedSubDistricts({ of }: { of: WaitedDistrict }) {
  const client = useMasterClient();
  const page = useQuery(
    client.waitlistDistrict.query({ params: { districtCode: String(of.district.code) } }),
  );
  if (page.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p role="status" className="sr-only">
          Loading the waitlist of {of.district.name}
        </p>
        {['a', 'b', 'c'].map((key) => (
          <Skeleton key={key} shape="block" className="h-20 w-full" />
        ))}
      </div>
    );
  }
  const problem = (
    <ReadProblem page={page} route={client.waitlistDistrict.route} what="This waitlist" />
  );
  if (page.isLoadingError) return problem;
  const { district, recent, subDistricts } = page.data;
  return (
    <div className="flex flex-col gap-4">
      {problem}
      <p role="status" className="text-sm text-foreground-muted">
        {subDistricts.length === 0
          ? 'No one waits here any more.'
          : `${people(district.waiting)}, ${recentWords(recent)}.`}
      </p>
      <ul className="flex flex-col divide-y divide-border">
        {subDistricts.map((waited) => (
          <li key={waited.subDistrict.code} className="flex flex-col gap-2 py-3 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium">{waited.subDistrict.name}</h3>
              <div className="flex gap-1.5">
                <SwitchBadge its={waited.subDistrict.switch} />
                <LiveBadge live={waited.subDistrict.live} />
              </div>
            </div>
            <p className="text-sm text-foreground-muted">
              {people(waited.people)}, {recentWords(waited.recent)}
            </p>
            <PlaceNote place={waited.subDistrict} />
            <Pincodes items={waited.pincodes} label={`Pincodes of ${waited.subDistrict.name}`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WaitlistTab() {
  const client = useMasterClient();
  const page = useQuery(client.waitlist.query());
  // The last one stays on the sheet while it leaves.
  const [shown, setShown] = useState<WaitedDistrict | null>(null);
  const [isOpen, setOpen] = useState(false);
  const columns: DataColumn<WaitedDistrict>[] = [
    {
      id: 'district',
      header: 'District',
      isRowHeader: true,
      // Beside the long words of what it needs, a state's name keeps its line.
      className: 'min-w-36',
      cell: ({ district, state }) => (
        <div className="flex flex-col gap-1">
          <span className="font-medium">{district.name}</span>
          <span className="text-xs text-foreground-muted">{state.name}</span>
        </div>
      ),
    },
    {
      id: 'people',
      header: 'People',
      className: 'tabular-nums whitespace-nowrap',
      cell: ({ district }) => formatCount(district.waiting),
    },
    {
      id: 'recent',
      header: `New in ${String(WAITLIST_RECENT_DAYS)} days`,
      className: 'tabular-nums whitespace-nowrap',
      cell: ({ recent }) => formatCount(recent),
    },
    {
      id: 'pincodes',
      header: 'Pincodes',
      className: 'tabular-nums whitespace-nowrap',
      cell: (row) => formatCount(row.pincodes),
    },
    {
      id: 'needs',
      header: 'Switch and what it needs',
      cell: ({ district }) => (
        <div className="flex flex-col items-start gap-1">
          <SwitchBadge its={district.switch} />
          <PlaceNote place={district} />
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      className: 'text-end',
      cell: (row) => (
        <Button
          variant="outline"
          size="sm"
          aria-label={`Pincodes waited for in ${row.district.name}`}
          onPress={() => {
            setShown(row);
            setOpen(true);
          }}
        >
          Pincodes
        </Button>
      ),
    },
  ];
  const problem = <ReadProblem page={page} route={client.waitlist.route} what="The waitlist" />;
  const { data } = page;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground-muted">
        Where people wait for delivery, the most waited first. Only counts are kept here, never who.
        A person is told once their pincode has been live for 30 minutes, and leaves the list then.
      </p>
      {page.isLoadingError ? null : problem}
      {data === undefined ? null : (
        <p role="status" className="font-medium">
          {data.people === 0
            ? 'No one waits now.'
            : `${people(data.people)} ${data.people === 1 ? 'waits' : 'wait'} for ${pincodes(data.pincodes)}.`}
        </p>
      )}
      <DataTable
        label="Districts people wait for"
        columns={columns}
        rows={data?.districts ?? []}
        rowKey={({ district }) => String(district.code)}
        rowLabel={({ district }) => district.name}
        isLoading={page.isPending}
        loadingLabel="Loading the waitlist"
        {...(page.isLoadingError ? { error: problem } : {})}
        empty="No one waits for a pincode of a district."
      />
      {data === undefined || data.unmapped.length === 0 ? null : (
        <Card title="No mapping" index={0}>
          <p className="text-sm text-foreground-muted">
            These pincodes are in no sub-district yet, so no hub can serve them. The Admin of a
            sub-district takes a pincode into it.
          </p>
          <ul className="flex flex-col divide-y divide-border">
            {data.unmapped.map((waited) => (
              <li key={waited.state.code} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <h4 className="font-medium">{waited.state.name}</h4>
                <p className="text-sm text-foreground-muted">
                  {people(waited.people)}, {recentWords(waited.recent)}
                </p>
                <Pincodes
                  items={waited.pincodes}
                  label={`Pincodes of ${waited.state.name} with no mapping`}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Sheet
        title={shown === null ? 'Waitlist' : `Waitlist of ${shown.district.name}`}
        description="Its sub-districts and pincodes people wait for. A pincode opens with its sub-district's switch, the district's and the state's."
        isOpen={isOpen && shown !== null}
        onOpenChange={setOpen}
      >
        {shown === null ? null : <WaitedSubDistricts of={shown} />}
      </Sheet>
    </div>
  );
}

import { Link, useMotionPreset } from '@beautinique/frontend-components';
import { ChevronRightIcon } from '@beautinique/frontend-icons';
import type { SellerQueue, SellerQueueItem } from '@beautinique/shared-contracts';
import { m } from 'motion/react';

import { applicationHref } from './address.ts';
import { PagedList } from './list-parts.tsx';
import { usePages } from './pages.ts';
import { Marks } from './parts.tsx';
import { useSellers } from './provider.tsx';
import { dayOf, waitWords } from './words.ts';

// The four lists of applications (D-553 rule 5): those that wait, the oldest first, and the answered
// ones, the newest first.

const WORDS: Readonly<Record<SellerQueue, { at: string; empty: string }>> = Object.freeze({
  toCheck: { at: 'Sent on', empty: 'No application waits.' },
  appeals: { at: 'Appealed on', empty: 'No appeal waits.' },
  sentBack: { at: 'Sent back on', empty: 'No application is sent back now.' },
  approved: { at: 'Approved on', empty: 'No seller is approved yet.' },
});

function QueueRow({
  item,
  list,
  index,
}: {
  item: SellerQueueItem;
  list: SellerQueue;
  index: number;
}) {
  const preset = useMotionPreset();
  const { applicationId, business, brand, relation, at, days, late, marks } = item;
  return (
    <m.li
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: { ...preset.enter, delay: index * preset.stagger } }}
    >
      <Link
        href={applicationHref(applicationId)}
        variant="quiet"
        className="group flex min-h-11 w-full items-center gap-3 rounded-lg px-4 py-3 no-underline transition-colors duration-base hover:bg-surface-muted"
      >
        <span className="flex min-w-0 grow flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium wrap-anywhere text-foreground">{business}</span>
            <Marks late={late} marks={marks} />
          </span>
          <span className="text-sm wrap-anywhere text-foreground-muted">
            {brand}, {relation === 'owner' ? 'its own brand' : 'as its distributor'}
          </span>
          <span className="text-sm text-foreground-muted">
            {WORDS[list].at} {dayOf(at)}
            {days === null ? '' : `, waits for ${waitWords(days)}`}
          </span>
        </span>
        <ChevronRightIcon
          size={20}
          className="shrink-0 text-foreground-muted transition-transform duration-base group-hover:translate-x-1"
        />
      </Link>
    </m.li>
  );
}

/** One list of applications; each opens its page. */
export function QueueTab({ list }: { list: SellerQueue }) {
  const { client } = useSellers();
  const its = usePages(client.sellerQueue.key({ query: { queue: list } }), (cursor, options) =>
    client.sellerQueue({ query: { queue: list, ...cursor } }, options),
  );
  return (
    <PagedList
      its={its}
      route={client.sellerQueue.route}
      what="The applications"
      next="The next applications"
      empty={WORDS[list].empty}
    >
      <ul
        ref={its.list}
        className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface p-1 shadow-sm"
      >
        {its.items.map((item, index) => (
          <QueueRow key={item.applicationId} item={item} list={list} index={index % 20} />
        ))}
      </ul>
    </PagedList>
  );
}

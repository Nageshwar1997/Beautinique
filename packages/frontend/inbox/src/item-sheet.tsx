import {
  districtHref,
  momentWords,
  stateHref,
  subDistrictHref,
  times,
} from '@beautinique/frontend-areas';
import { Link, Sheet } from '@beautinique/frontend-components';

import type { InboxItem } from './client.ts';
import { SeverityBadge } from './row.tsx';
import { trouble } from './words.ts';

type Level = NonNullable<InboxItem['place']>['level'];

/** The page of the place an item is about, in the words of its link. */
const PLACE_PAGES: Readonly<Record<Level, { href: (code: number) => string; words: string }>> =
  Object.freeze({
    state: { href: stateHref, words: 'Open the state' },
    district: { href: districtHref, words: 'Open the district' },
    subDistrict: { href: subDistrictHref, words: 'Open the sub-district' },
  });

function PlaceLink({ place }: { place: NonNullable<InboxItem['place']> }) {
  const page = PLACE_PAGES[place.level];
  return (
    <Link href={page.href(place.code)} variant="standalone" className="self-start">
      {page.words}
    </Link>
  );
}

export interface ItemSheetProps {
  /** The item, or `null` before one was opened. */
  item: InboxItem | null;
  /** Whether it was put right while it is open here, at a time the list did not say. */
  isGone?: boolean;
  isOpen: boolean;
  onClose: () => void;
}

/** The detail of an item: what happened and when, whether it is put right, and its place's page. */
export function ItemSheet({ item, isGone = false, isOpen, onClose }: ItemSheetProps) {
  const about = item === null ? null : trouble(item);
  const place = item?.place ?? null;
  return (
    <Sheet
      title={item?.title ?? 'Inbox'}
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
            <dt className="text-foreground-muted">{item.alert === null ? 'When' : 'First'}</dt>
            <dd className="font-medium">{momentWords(item.createdAt)}</dd>
            {item.alert === null ? null : (
              <>
                <dt className="text-foreground-muted">Last</dt>
                <dd className="font-medium">{momentWords(item.alert.lastAt)}</dd>
                <dt className="text-foreground-muted">How often</dt>
                <dd className="font-medium">{times(item.alert.count)}</dd>
              </>
            )}
            {about === null ? null : (
              <>
                <dt className="text-foreground-muted">Put right</dt>
                <dd className="font-medium">
                  {about.resolvedAt !== null
                    ? momentWords(about.resolvedAt)
                    : isGone
                      ? 'Since you opened it'
                      : 'Not yet'}
                </dd>
              </>
            )}
          </dl>
          {place === null ? null : <PlaceLink place={place} />}
        </div>
      )}
    </Sheet>
  );
}

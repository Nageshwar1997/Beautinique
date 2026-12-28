import { momentWords, times } from '@beautinique/frontend-areas';
import { Badge, cn, useMotionPreset } from '@beautinique/frontend-components';
import { m } from 'motion/react';

import type { InboxItem } from './client.ts';
import { SEVERITY_TONES, trouble, type Severity } from './words.ts';

/** "Severity 1", in its colour. */
export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <Badge tone={SEVERITY_TONES[severity]} dot>
      Severity {severity}
    </Badge>
  );
}

/** What a row says under its title: how often, when last, and whether it is put right. */
function Facts({ item }: { item: InboxItem }) {
  const { alert } = item;
  const about = trouble(item);
  return (
    <>
      <span>
        {alert === null
          ? momentWords(item.createdAt)
          : `${times(alert.count)}, last ${momentWords(alert.lastAt)}`}
      </span>
      {about === null || about.resolvedAt === null ? null : <Badge tone="success">Resolved</Badge>}
    </>
  );
}

export interface InboxRowProps {
  item: InboxItem;
  /** Its place in the list: the rows come in one after the other. */
  index: number;
  /** The name of its box, where a list has the items of more than one. */
  box?: string;
  /** Opens the item's detail; without it the row is plain text. */
  onOpen?: (item: InboxItem) => void;
}

/** One item of an inbox, as a list item. */
export function InboxRow({ item, index, box, onOpen }: InboxRowProps) {
  const preset = useMotionPreset();
  const content = (
    <>
      <span className="flex flex-wrap items-center gap-2">
        {item.alert === null ? null : <SeverityBadge severity={item.alert.severity} />}
        <span className={cn('wrap-anywhere', item.read ? 'font-medium' : 'font-semibold')}>
          {item.title}
        </span>
        {box === undefined ? null : <Badge tone="neutral">{box}</Badge>}
        {item.read ? null : <span className="sr-only">(unread)</span>}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-sm text-foreground-muted">
        <Facts item={item} />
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

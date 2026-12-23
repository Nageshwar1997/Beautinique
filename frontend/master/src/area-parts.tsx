import { gapLines, openWords } from '@beautinique/frontend-areas';
import { WarningIcon } from '@beautinique/frontend-icons';
import type { AreaGap, AreaSwitch, OpenWork } from '@beautinique/shared-contracts';
import { formatTime } from '@beautinique/shared-clock';

// What the Areas page says of a place under its name: what it lacks, and that it is closing.

/** The part of a whole a place's name stands with: its switch and what is open there. */
interface Place {
  gaps: readonly AreaGap[];
  switch: AreaSwitch;
  open: OpenWork;
}

/**
 * What a place lacks: why it cannot go on yet, or, once on, a warning only (D-022). While it is
 * closing (D-541 rule 5), when it goes off instead. Words, never a colour alone.
 */
export function PlaceNote({ place }: { place: Place }) {
  const { closing, on } = place.switch;
  if (closing !== null) {
    const isClear = place.open.orders + place.open.returns === 0;
    return (
      <p className="text-xs text-warning-subtle-foreground">
        No new order comes in. {openWords(place.open)} It goes off at{' '}
        {formatTime(new Date(closing.offFrom))}
        {isClear ? '.' : ' at the earliest, once that is done.'}
      </p>
    );
  }
  if (place.gaps.length === 0) return null;
  return (
    <p
      className={`flex items-start gap-1.5 text-xs ${on ? 'text-warning-subtle-foreground' : 'text-foreground-muted'}`}
    >
      {on ? <WarningIcon size={16} className="shrink-0" /> : null}
      <span>
        {on ? <span className="sr-only">Warning: </span> : null}
        {gapLines(place)
          .map(({ text }) => text)
          .join('. ')}
      </span>
    </p>
  );
}

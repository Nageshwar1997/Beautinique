import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from '@beautinique/frontend-icons';
import {
  parseAbsolute,
  parseDate,
  toCalendarDate,
  today,
  toZoned,
  type DateValue,
} from '@internationalized/date';
import {
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import {
  Button as AriaButton,
  ButtonContext,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  CalendarStateContext,
  DateFieldStateContext,
  DateInput,
  DatePicker as AriaDatePicker,
  DatePickerStateContext,
  DateRangePicker as AriaDateRangePicker,
  DateRangePickerStateContext,
  DateSegment,
  Dialog as AriaDialog,
  Group,
  Heading,
  I18nProvider,
  RangeCalendar,
  RangeCalendarStateContext,
  type CalendarCellRenderProps,
  type DateSegmentProps,
  type TimeValue,
} from 'react-aria-components';

import { Button, TOUCH_TARGET } from './button.tsx';
import { Sheet } from './dialog.tsx';
import { FieldParts, fieldStyles } from './field.tsx';
import { cn } from './merge.ts';
import { Floating } from './popover.tsx';
import { useMotionPreset } from './provider.tsx';

const { root, box } = fieldStyles();

/** India's time zone: a date with a time is shown and typed in it, whatever the device says. */
export const INDIA_TIME_ZONE = 'Asia/Kolkata';

/** Today in India as `YYYY-MM-DD`, such as `minValue={todayInIndia()}` for "not in the past". */
export const todayInIndia = (): string => today(INDIA_TIME_ZONE).toString();

/** A date as text: `YYYY-MM-DD` without a time; an ISO instant (`...Z`) with one. */
const toDateValue = (text: string, withTime: boolean): DateValue =>
  withTime ? parseAbsolute(text, INDIA_TIME_ZONE) : parseDate(text);

const fromDateValue = (value: DateValue, withTime: boolean): string =>
  withTime && 'timeZone' in value ? value.toAbsoluteString() : toCalendarDate(value).toString();

/** Where an empty field starts from: today (at midnight in India with a time), so its type is right. */
/** Midnight today in India: where a time starts before one is chosen. */
const startOfTodayInIndia = () => toZoned(today(INDIA_TIME_ZONE), INDIA_TIME_ZONE);

const placeholderFor = (withTime: boolean): DateValue =>
  withTime ? startOfTodayInIndia() : today(INDIA_TIME_ZONE);

/**
 * One part of a date (day, month, year, hour): the part being typed is filled with the brand. At
 * least 24 px wide, a target a finger can hit (WCAG 2.5.8).
 */
const SEGMENT =
  'min-w-6 rounded-sm px-0.5 text-center tabular-nums caret-transparent outline-none transition-colors duration-fast ease-standard data-placeholder:text-foreground-subtle data-focused:bg-brand data-focused:text-brand-foreground data-[type=literal]:min-w-0 data-[type=literal]:px-0 data-[type=literal]:text-foreground-subtle';

/** The box of the parts; while the calendar is open (the focus is in it) it keeps the brand edge. */
const OPEN_BOX =
  'h-auto min-h-12 pe-1 group-data-open/field:border-brand group-data-open/field:ring-4 group-data-open/field:ring-brand/15';

const OPEN_BUTTON = `${TOUCH_TARGET} relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground-subtle outline-none transition-colors duration-base ease-standard data-hovered:bg-surface-muted data-hovered:text-brand-text data-pressed:bg-brand-subtle data-focus-visible:focus-ring data-disabled:cursor-not-allowed`;

const NAV_BUTTON = `${TOUCH_TARGET} relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground outline-none transition-[background-color,scale] duration-base ease-standard data-hovered:bg-surface-muted data-pressed:scale-90 data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:opacity-40`;

const NATIVE_SELECT =
  'h-9 cursor-pointer rounded-md border border-border-strong bg-surface px-2 text-base font-medium text-foreground shadow-xs outline-none transition-colors duration-base ease-standard hover:border-foreground-muted focus-visible:focus-ring disabled:cursor-not-allowed';

const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTES = Array.from({ length: 60 }, (_, index) => index);
const twoDigits = (value: number): string => String(value).padStart(2, '0');

const TIME_SELECT = `${NATIVE_SELECT} tabular-nums`;

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2000, index, 1)),
  ),
);

/** The calendar's state, single or range: both share what the header and the grid need. */
function useCalendarState() {
  const single = useContext(CalendarStateContext);
  const range = useContext(RangeCalendarStateContext);
  return single ?? range;
}

/**
 * react-aria ends a half-chosen range at a release on anything in the calendar but a button, which
 * it hears on the window, and a select is none. So while the first day waits for the last one, a
 * release on our selects stays here, unless it ends a drag over the days.
 */
function useHalfRangeKept() {
  const range = useContext(RangeCalendarStateContext);
  return (event: PointerEvent) => {
    if (range !== null && range.anchorDate !== null && !range.isDragging) event.stopPropagation();
  };
}

/**
 * Month and year as two native selects (a phone shows its own wheel), so a far date (a date of
 * birth) is two choices, not dozens of presses. Years: `minValue` to `maxValue`, or 100 years back
 * and 10 ahead.
 */
function MonthYear() {
  const state = useCalendarState();
  const keepHalfRange = useHalfRangeKept();
  if (state === null) return null;
  const focused = state.focusedDate;
  const now = today(INDIA_TIME_ZONE);
  const firstYear = state.minValue?.year ?? now.year - 100;
  const lastYear = state.maxValue?.year ?? now.year + 10;
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
  return (
    <div className="flex min-w-0 flex-1 justify-center gap-1.5" onPointerUp={keepHalfRange}>
      <select
        aria-label="Month"
        value={focused.month}
        disabled={state.isDisabled}
        onChange={(event) => {
          state.setFocusedDate(focused.set({ month: Number(event.target.value) }));
        }}
        className={NATIVE_SELECT}
      >
        {MONTHS.map((name, index) => (
          <option key={name} value={index + 1}>
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label="Year"
        value={focused.year}
        disabled={state.isDisabled}
        onChange={(event) => {
          state.setFocusedDate(focused.set({ year: Number(event.target.value) }));
        }}
        className={NATIVE_SELECT}
      >
        {years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
    </div>
  );
}

function CalendarHeader() {
  return (
    <header className="flex items-center gap-1 pb-3">
      <AriaButton slot="previous" className={NAV_BUTTON}>
        <ChevronLeftIcon size={20} />
      </AriaButton>
      {/* The month's name stays for screen readers; eyes get the two selects. */}
      <Heading className="sr-only" />
      <MonthYear />
      <AriaButton slot="next" className={NAV_BUTTON}>
        <ChevronRightIcon size={20} />
      </AriaButton>
    </header>
  );
}

/** A day of the calendar: round, the chosen one filled with the brand, today with a dot. */
function cellClass(props: CalendarCellRenderProps, range: boolean): string {
  const { isSelected, isSelectionStart, isSelectionEnd, isHovered, isPressed } = props;
  const off = props.isDisabled || props.isUnavailable;
  const edge = range && (isSelectionStart || isSelectionEnd);
  return cn(
    'relative flex size-10 cursor-pointer items-center justify-center text-sm tabular-nums pointer-coarse:size-11 text-foreground outline-none',
    'transition-[background-color,color,box-shadow,scale] duration-fast ease-standard',
    props.isOutsideMonth && 'invisible',
    props.isFocusVisible && 'focus-ring',
    isPressed && !off && 'scale-90',
    props.isToday &&
      'font-semibold text-brand-text after:absolute after:bottom-1.5 after:size-1 after:rounded-full after:bg-current',
    !isSelected && 'rounded-full',
    !isSelected && isHovered && !off && 'bg-brand-subtle text-brand-subtle-foreground',
    isSelected &&
      !range &&
      'rounded-full bg-brand font-semibold text-brand-foreground shadow-sm shadow-brand/30',
    isSelected && range && !edge && 'rounded-none bg-brand-subtle text-brand-subtle-foreground',
    edge && 'bg-brand font-semibold text-brand-foreground',
    range && isSelectionStart && 'rounded-s-full',
    range && isSelectionEnd && 'rounded-e-full',
    off && 'cursor-not-allowed text-foreground-subtle',
    // A contrast theme takes the fills away, so a chosen day has the theme's own colours.
    isSelected &&
      'forced-color-adjust-none forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:outline-[CanvasText]',
    props.isUnavailable && 'line-through',
  );
}

/**
 * The days of the shown month. A new month slides in from the side it came from (`transform` and
 * `opacity`, DS-4.11) on the same element, so the focused day keeps the focus.
 */
function MonthGrid({ range = false }: { range?: boolean }) {
  const state = useCalendarState();
  const preset = useMotionPreset();
  const grid = useRef<HTMLDivElement>(null);
  const month = state?.visibleRange.start.toString();
  const shown = useRef(month);
  useEffect(() => {
    const element = grid.current;
    const before = shown.current;
    shown.current = month;
    if (element === null || month === undefined || before === undefined || before === month) {
      return;
    }
    const { duration, ease } = preset.enter;
    if (duration === 0 || typeof element.animate !== 'function') return;
    // `YYYY-MM-DD` texts sort as the days do.
    const from = month > before ? 12 : -12;
    element.animate(
      [
        { opacity: 0, transform: `translateX(${String(from)}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: duration * 1000, easing: `cubic-bezier(${ease.join(',')})` },
    );
  }, [month, preset]);
  return (
    <div ref={grid}>
      <CalendarGrid
        className={cn(
          'border-separate',
          // Seven days of 44 px on a touch screen leave no room between them below 350 px (DS-5.1).
          range
            ? 'border-spacing-x-0 border-spacing-y-1'
            : 'border-spacing-1 max-[350px]:border-spacing-x-0',
        )}
      >
        <CalendarGridHeader>
          {(day) => (
            <CalendarHeaderCell className="pb-1 text-xs font-medium text-foreground-muted">
              {day}
            </CalendarHeaderCell>
          )}
        </CalendarGridHeader>
        <CalendarGridBody>
          {(date) => <CalendarCell date={date} className={(props) => cellClass(props, range)} />}
        </CalendarGridBody>
      </CalendarGrid>
    </div>
  );
}

/** A phone: the calendar would not fit beside the field, so it opens as a sheet from the bottom. */
const SMALL_SCREEN = '(max-width: 639px)';

function watchSmallScreen(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(SMALL_SCREEN);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

const isSmallScreen = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(SMALL_SCREEN).matches;

/**
 * Where the calendar opens: a floating box by the field, or on a phone a sheet from the bottom
 * (the page behind dimmed; Escape or a press outside closes it). The focus moves in either way.
 */
function CalendarOverlay({ title, children }: { title: string; children: ReactNode }) {
  const small = useSyncExternalStore(watchSmallScreen, isSmallScreen, () => false);
  if (small) {
    return (
      <Sheet side="bottom" title={title}>
        <div className="flex justify-center">{children}</div>
      </Sheet>
    );
  }
  return (
    <Floating placement="bottom end" className="p-3">
      <AriaDialog className="flex justify-center outline-none">{children}</AriaDialog>
    </Floating>
  );
}

/**
 * After the calendar closes, the focus goes back to its button. react-aria does this too, one frame
 * after the box leaves, but with the exit animation that frame is sometimes missed and the focus
 * fell to the page. So frame by frame, for up to a second and a half: while the focus is still in
 * the closing box, wait; on the page, back to the button; anywhere else (a press on another field),
 * leave it there.
 */
function focusBackTo(opener: RefObject<HTMLButtonElement | null>) {
  let frames = 90;
  const check = () => {
    const active = document.activeElement;
    if (active === null || active === document.body) {
      opener.current?.focus({ preventScroll: true });
      return;
    }
    if (frames > 0 && active.closest('[role="dialog"]') !== null) {
      frames -= 1;
      requestAnimationFrame(check);
    }
  };
  requestAnimationFrame(check);
}

/** The time zone after a time: plain text, so typing runs on to the next field. */
function IstMark() {
  return <span className="text-sm text-foreground-muted">IST</span>;
}

interface TimeSelectsProps {
  label: string;
  /** The time chosen so far; none yet shows midnight, the time react-aria takes then. */
  time: TimeValue | null;
  onChange: (time: TimeValue) => void;
}

/**
 * Hour, minute and am or pm as three native selects (a phone shows its own wheel, as for the month
 * and the year), every minute there, so a time typed in the box shows here as it is.
 */
function TimeSelects({ label, time, onChange }: TimeSelectsProps) {
  const id = useId();
  // Zoned to India, so the value stays an instant once the day joins it.
  const shown = time ?? startOfTodayInIndia();
  const pm = shown.hour >= 12;
  const choose = (fields: { hour?: number; minute?: number }) => {
    onChange(shown.set(fields));
  };
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
      <span id={id} className="text-xs font-medium text-foreground-muted">
        {label}
      </span>
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Hour"
          value={shown.hour % 12 === 0 ? 12 : shown.hour % 12}
          onChange={(event) => {
            choose({ hour: (Number(event.target.value) % 12) + (pm ? 12 : 0) });
          }}
          className={TIME_SELECT}
        >
          {HOURS.map((hour) => (
            <option key={hour} value={hour}>
              {twoDigits(hour)}
            </option>
          ))}
        </select>
        <span aria-hidden="true" className="font-semibold text-foreground-subtle">
          :
        </span>
        <select
          aria-label="Minute"
          value={shown.minute}
          onChange={(event) => {
            choose({ minute: Number(event.target.value) });
          }}
          className={TIME_SELECT}
        >
          {MINUTES.map((minute) => (
            <option key={minute} value={minute}>
              {twoDigits(minute)}
            </option>
          ))}
        </select>
        <select
          aria-label="am or pm"
          value={pm ? 'pm' : 'am'}
          onChange={(event) => {
            choose({ hour: (shown.hour % 12) + (event.target.value === 'pm' ? 12 : 0) });
          }}
          className={TIME_SELECT}
        >
          <option value="am">am</option>
          <option value="pm">pm</option>
        </select>
        <IstMark />
      </div>
    </div>
  );
}

/** Under the days: a line, then the time. As wide as the calendar, never wider (the times wrap). */
const UNDER_DAYS = 'mt-3 flex w-0 min-w-full flex-wrap gap-y-3 border-t border-border pt-3';

/** Done closes a calendar with a time (a day press no longer does). */
function DoneButton({ onDone, className }: { onDone: () => void; className: string }) {
  return (
    // Not the field's opening button: the picker hands its own props to every button inside.
    <ButtonContext.Provider value={null}>
      <Button size="sm" onPress={onDone} className={className}>
        Done
      </Button>
    </ButtonContext.Provider>
  );
}

function DayTime() {
  const state = useContext(DatePickerStateContext);
  if (state === null) return null;
  return (
    <div className={cn(UNDER_DAYS, 'items-end gap-x-4')}>
      <TimeSelects
        label="Time"
        time={state.timeValue}
        onChange={(time) => {
          state.setTimeValue(time);
        }}
      />
      <DoneButton
        className="ms-auto"
        onDone={() => {
          state.setOpen(false);
        }}
      />
    </div>
  );
}

/**
 * The times of a range, inside the calendar: react-aria ends a half-chosen range as the focus leaves
 * the calendar, so with a start time set before the last day, that day would start a new range.
 */
function RangeTimes() {
  const state = useContext(DateRangePickerStateContext);
  const keepHalfRange = useHalfRangeKept();
  if (state === null) return null;
  return (
    <div className={cn(UNDER_DAYS, 'gap-x-5')} onPointerUp={keepHalfRange}>
      <TimeSelects
        label="Start time"
        time={state.timeRange?.start ?? null}
        onChange={(time) => {
          state.setTime('start', time);
        }}
      />
      <TimeSelects
        label="End time"
        time={state.timeRange?.end ?? null}
        onChange={(time) => {
          state.setTime('end', time);
        }}
      />
    </div>
  );
}

/** Outside the calendar: a press on Done ends a half-chosen range, as leaving the days does. */
function RangeDone() {
  const state = useContext(DateRangePickerStateContext);
  if (state === null) return null;
  return (
    <DoneButton
      className="mt-3 self-end"
      onDone={() => {
        state.setOpen(false);
      }}
    />
  );
}

/**
 * The box of a date's parts. Text that comes into a part in one go (a keyboard's suggestion,
 * dictation, autofill: one `beforeinput` with all of it) reached react-aria's part as one key, so
 * the value stayed empty. Here it goes in one character at a time, as if typed, each into the part
 * that has the focus by then; one character, a deletion and a composition go on as they are.
 */
function PartsBox({ className, children }: { className: string; children: ReactNode }) {
  const parts = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = parts.current;
    if (element === null) return;
    const split = (event: InputEvent) => {
      const { data, inputType } = event;
      if (data === null || !inputType.startsWith('insert')) return;
      if (inputType === 'insertCompositionText') return;
      const characters = Array.from(new Intl.Segmenter().segment(data), (part) => part.segment);
      if (characters.length < 2) return;
      // Caught on the way down, before the part's own listener: it never gets the text whole.
      event.stopPropagation();
      event.preventDefault();
      for (const character of characters) {
        const part = document.activeElement;
        if (!(part instanceof HTMLElement) || !element.contains(part)) return;
        // Each one rendered before the next, so the next one reads the field as it is now.
        flushSync(() => {
          part.dispatchEvent(
            new InputEvent('beforeinput', {
              inputType: 'insertText',
              data: character,
              bubbles: true,
              cancelable: true,
            }),
          );
        });
      }
    };
    element.addEventListener('beforeinput', split, { capture: true });
    return () => {
      element.removeEventListener('beforeinput', split, { capture: true });
    };
  }, []);
  return (
    <div
      ref={parts}
      className={cn('flex min-w-0 flex-1 flex-wrap items-center py-2 text-base', className)}
    >
      {children}
    </div>
  );
}

/** Which day of a field: a DatePicker has the start only. */
type End = 'start' | 'end';

/**
 * What the parts of a day say: `missing` with a part taken out or not typed yet, `whole` when they
 * are the day react-aria holds, `other` when they make no real day (31 February), which react-aria
 * puts right as the field is left.
 */
type PartsSay = 'missing' | 'whole' | 'other';

/** `held` is the day react-aria holds, which stays while a part of it is missing. */
type OnParts = (end: End, say: PartsSay, held: DateValue | null) => void;

/** One part of a day; the first one also says how the parts are together. */
function DayPart({
  segment,
  end,
  onParts,
}: Pick<DateSegmentProps, 'segment'> & { end: End; onParts: OnParts }) {
  const state = useContext(DateFieldStateContext);
  // After every render: `onParts` acts only on a change of what they say.
  useEffect(() => {
    if (state?.segments[0] !== segment) return;
    const { value, dateValue, segments } = state;
    if (segments.some((part) => part.isPlaceholder)) {
      onParts(end, 'missing', value);
      return;
    }
    // react-aria counts a day without a time in UTC; one with a time has its own zone.
    const isHeld = value !== null && value.toDate('UTC').getTime() === dateValue.getTime();
    onParts(end, isHeld ? 'whole' : 'other', value);
  });
  return <DateSegment segment={segment} className={SEGMENT} />;
}

/** The parts of one day in the box. */
function DayParts({ end, slot, onParts }: { end: End; slot?: End; onParts: OnParts }) {
  return (
    <DateInput {...(slot === undefined ? {} : { slot })} className="flex flex-wrap items-center">
      {(segment) => <DayPart segment={segment} end={end} onParts={onParts} />}
    </DateInput>
  );
}

/**
 * A day with a missing part is no day. react-aria tells nobody when a part is taken out: the form
 * would keep, and send, a day the box no longer shows. Here the form gets null at once, while
 * react-aria goes on with the last whole day (`held`): given null, it would empty the other parts
 * too. Typed whole again, the form gets the day back. A range is whole once both its ends are.
 *
 * `given` is the form's value; the same day must be the same object, since react-aria fills every
 * part in again for a new one.
 */
function useWholeDays<T extends object>({
  given,
  tell,
  dayOf,
}: {
  given: T | null;
  tell: (days: T | null) => void;
  dayOf: (days: T, end: End) => DateValue;
}) {
  const [held, setHeld] = useState<T | null>(null);
  /** The ends with a missing part, each with the day react-aria holds for it. */
  const missing = useRef(new Map<End, DateValue | null>());
  // The form has other days now: they take the place of the held ones.
  if (held !== null && given !== null && given !== held) setHeld(null);
  return {
    value: given ?? held,
    /** The days in react-aria are not the form's: a part is missing. */
    isMissing: given === null && held !== null,
    onChange: (next: T | null) => {
      // One end typed whole while a part of the other is missing: react-aria adds the day it holds.
      const isHalf =
        next !== null &&
        [...missing.current].some(([end, day]) => day !== null && dayOf(next, end) === day);
      if (isHalf) {
        setHeld(next);
        return;
      }
      setHeld((before) => (before === null ? null : next));
      tell(next);
    },
    onParts: ((end, say, day) => {
      const ends = missing.current;
      if (say === 'missing') {
        const isFirst = ends.size === 0;
        ends.set(end, day);
        if (isFirst && given !== null) {
          setHeld(given);
          tell(null);
        }
      } else if (say === 'whole' && ends.delete(end) && ends.size === 0) {
        if (given === null && held !== null) tell(held);
      }
    }) satisfies OnParts,
  };
}

/** What a field with a missing part sends with a native form: nothing, under its own name. */
function NoDay({ name }: { name: string | undefined }) {
  return name === undefined ? null : <input type="hidden" name={name} value="" />;
}

interface DateFieldBaseProps {
  /** Always shown above the field (DS-6.11). */
  label: string;
  /**
   * A time too (hour and minute, India time); the value is then an ISO instant. The time is typed
   * in the box or chosen under the calendar, which then stays open until Done.
   */
  withTime?: boolean;
  /** The first day that can be chosen, `YYYY-MM-DD`, such as `todayInIndia()`. */
  minValue?: string;
  /** The last day that can be chosen, `YYYY-MM-DD`. */
  maxValue?: string;
  /** Days that cannot be chosen (struck out), given as `YYYY-MM-DD`. */
  isDateUnavailable?: (date: string) => boolean;
  description?: ReactNode;
  /** The error. Given, the field is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  isInvalid?: boolean;
  isRequired?: boolean;
  isDisabled?: boolean;
  autoFocus?: boolean;
  id?: string;
  onOpenChange?: (isOpen: boolean) => void;
  onBlur?: () => void;
  /** Classes of the outer element (label, field, hint, error). */
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

const DAY_TEXT = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `YYYY-MM-DD` as people read a date here: "1 Dec 2026" (DS-4.5). */
const showDay = (day: string): string => DAY_TEXT.format(new Date(`${day}T00:00:00Z`));

/**
 * What is wrong with a chosen day, in our words. react-aria has the same checks, but writes them in
 * the browser's language and date format; ours come first.
 */
function dayProblem(value: DateValue | null, props: DateFieldBaseProps): string | null {
  if (value === null) return null;
  const day = toCalendarDate(value).toString();
  // `YYYY-MM-DD` texts sort as the days do.
  if (props.minValue !== undefined && day < props.minValue) {
    return `Choose ${showDay(props.minValue)} or later.`;
  }
  if (props.maxValue !== undefined && day > props.maxValue) {
    return `Choose ${showDay(props.maxValue)} or earlier.`;
  }
  if (props.isDateUnavailable?.(day) === true) return 'This date is not available.';
  return null;
}

/** The props react-aria's two date pickers share, from ours. */
function sharedProps(
  props: DateFieldBaseProps,
  opener: RefObject<HTMLButtonElement | null>,
  isMissing: boolean,
) {
  const withTime = props.withTime ?? false;
  const unavailable = props.isDateUnavailable;
  return {
    granularity: withTime ? ('minute' as const) : ('day' as const),
    placeholderValue: placeholderFor(withTime),
    shouldForceLeadingZeros: true,
    // As a part, "IST" takes the focus after am or pm and typing stops there; IstMark shows it.
    hideTimeZone: true,
    // With a time, a day press leaves the calendar open for the time under it.
    shouldCloseOnSelect: !withTime,
    validationBehavior: 'aria' as const,
    // Without either, react-aria's own checks still count (a day before `minValue`), but not of a
    // day with a missing part.
    ...(props.isInvalid === undefined
      ? props.errorMessage === undefined
        ? isMissing
          ? { isInvalid: false }
          : {}
        : { isInvalid: true }
      : { isInvalid: props.isInvalid }),
    ...(props.minValue === undefined ? {} : { minValue: parseDate(props.minValue) }),
    // With a time, the whole last day can be chosen, to its last minute.
    ...(props.maxValue === undefined
      ? {}
      : {
          maxValue: withTime
            ? toZoned(parseDate(props.maxValue), INDIA_TIME_ZONE).set({
                hour: 23,
                minute: 59,
                second: 59,
                millisecond: 999,
              })
            : parseDate(props.maxValue),
        }),
    ...(unavailable === undefined
      ? {}
      : { isDateUnavailable: (date: DateValue) => unavailable(toCalendarDate(date).toString()) }),
    ...(props.isRequired === undefined ? {} : { isRequired: props.isRequired }),
    ...(props.isDisabled === undefined ? {} : { isDisabled: props.isDisabled }),
    ...(props.autoFocus === undefined ? {} : { autoFocus: props.autoFocus }),
    ...(props.id === undefined ? {} : { id: props.id }),
    onOpenChange: (open: boolean) => {
      props.onOpenChange?.(open);
      if (!open) focusBackTo(opener);
    },
    ...(props.onBlur === undefined ? {} : { onBlur: props.onBlur }),
    ...(props.ref === undefined ? {} : { ref: props.ref }),
    className: root({ className: cn('group/field', props.className) }),
  };
}

export interface DatePickerProps extends DateFieldBaseProps {
  /** `YYYY-MM-DD`, or with `withTime` an ISO instant (`2026-10-30T04:30:00.000Z`); null is empty. */
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
  /** Sends the value with a native form (a hidden input). */
  name?: string;
}

/**
 * A date (and with `withTime` a time) in the Indian way: dd/mm/yyyy, India time (react-aria's
 * DatePicker in `en-IN`). Each part can be typed, or moved with the arrow keys, and the button
 * opens a month calendar. The value is text a form and the API take as it is.
 *
 * ```tsx
 * <DatePicker label="Date of birth" value={dob} onChange={setDob} maxValue={todayInIndia()} />
 * ```
 */
export function DatePicker(props: DatePickerProps) {
  const withTime = props.withTime ?? false;
  const opener = useRef<HTMLButtonElement>(null);
  const { value, defaultValue, onChange, name } = props;
  const [own, setOwn] = useState(defaultValue ?? null);
  const text = value === undefined ? own : value;
  const given = useMemo(
    () => (text === null ? null : toDateValue(text, withTime)),
    [text, withTime],
  );
  const { isMissing, onParts, ...days } = useWholeDays<DateValue>({
    given,
    tell: (day) => {
      const next = day === null ? null : fromDateValue(day, withTime);
      setOwn(next);
      onChange?.(next);
    },
    dayOf: (day) => day,
  });
  return (
    <I18nProvider locale="en-IN">
      <AriaDatePicker
        {...sharedProps(props, opener, isMissing)}
        validate={(next) => dayProblem(next, props)}
        {...days}
        {...(name === undefined || isMissing ? {} : { name })}
      >
        {isMissing ? <NoDay name={name} /> : null}
        <FieldParts
          label={props.label}
          description={props.description}
          errorMessage={props.errorMessage}
          ownErrors
        >
          <Group className={box({ className: OPEN_BOX })}>
            <PartsBox className="gap-x-1.5">
              <DayParts end="start" onParts={onParts} />
              {withTime ? <IstMark /> : null}
            </PartsBox>
            <AriaButton ref={opener} className={OPEN_BUTTON}>
              <CalendarIcon size={20} />
            </AriaButton>
          </Group>
        </FieldParts>
        <CalendarOverlay title={props.label}>
          <div className="flex flex-col">
            <Calendar>
              <CalendarHeader />
              <MonthGrid />
            </Calendar>
            {withTime ? <DayTime /> : null}
          </div>
        </CalendarOverlay>
      </AriaDatePicker>
    </I18nProvider>
  );
}

/** A range of dates: both ends, as in DatePicker's value. */
export interface DateRange {
  start: string;
  end: string;
}

export interface DateRangePickerProps extends DateFieldBaseProps {
  value?: DateRange | null;
  defaultValue?: DateRange | null;
  onChange?: (value: DateRange | null) => void;
  /** Send the two ends with a native form (hidden inputs). */
  startName?: string;
  endName?: string;
}

/**
 * A from-to range (an offer's validity, a report's period): two dates in one box, and a calendar
 * where the first press starts the range and the second ends it. The same formats as DatePicker.
 *
 * ```tsx
 * <DateRangePicker label="Valid" minValue={todayInIndia()} value={validity} onChange={setValidity} />
 * ```
 */
export function DateRangePicker(props: DateRangePickerProps) {
  const withTime = props.withTime ?? false;
  const opener = useRef<HTMLButtonElement>(null);
  const { value, defaultValue, onChange, startName, endName } = props;
  const [own, setOwn] = useState(defaultValue ?? null);
  const range = value === undefined ? own : value;
  const start = range?.start;
  const end = range?.end;
  const given = useMemo(
    () =>
      start === undefined || end === undefined
        ? null
        : { start: toDateValue(start, withTime), end: toDateValue(end, withTime) },
    [start, end, withTime],
  );
  const { isMissing, onParts, ...days } = useWholeDays<{ start: DateValue; end: DateValue }>({
    given,
    tell: (ends) => {
      const next =
        ends === null
          ? null
          : { start: fromDateValue(ends.start, withTime), end: fromDateValue(ends.end, withTime) };
      setOwn(next);
      onChange?.(next);
    },
    dayOf: (ends, which) => ends[which],
  });
  return (
    <I18nProvider locale="en-IN">
      <AriaDateRangePicker
        {...sharedProps(props, opener, isMissing)}
        // Typed as never empty, but react-aria calls it with null while the field is empty.
        validate={(range: { start: DateValue; end: DateValue } | null) =>
          range === null
            ? null
            : (dayProblem(range.start, props) ??
              dayProblem(range.end, props) ??
              (range.end.compare(range.start) < 0 ? 'The end must not be before the start.' : null))
        }
        {...days}
        {...(startName === undefined || isMissing ? {} : { startName })}
        {...(endName === undefined || isMissing ? {} : { endName })}
      >
        {isMissing ? (
          <>
            <NoDay name={startName} />
            <NoDay name={endName} />
          </>
        ) : null}
        <FieldParts
          label={props.label}
          description={props.description}
          errorMessage={props.errorMessage}
          ownErrors
        >
          <Group className={box({ className: OPEN_BOX })}>
            <PartsBox className="gap-x-2">
              <DayParts end="start" slot="start" onParts={onParts} />
              {withTime ? <IstMark /> : null}
              <span aria-hidden="true" className="text-foreground-subtle">
                to
              </span>
              <DayParts end="end" slot="end" onParts={onParts} />
              {withTime ? <IstMark /> : null}
            </PartsBox>
            <AriaButton ref={opener} className={OPEN_BUTTON}>
              <CalendarIcon size={20} />
            </AriaButton>
          </Group>
        </FieldParts>
        <CalendarOverlay title={props.label}>
          <div className="flex flex-col">
            <RangeCalendar>
              <CalendarHeader />
              <MonthGrid range />
              {withTime ? <RangeTimes /> : null}
            </RangeCalendar>
            {withTime ? <RangeDone /> : null}
          </div>
        </CalendarOverlay>
      </AriaDateRangePicker>
    </I18nProvider>
  );
}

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
  useRef,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from 'react';
import { flushSync } from 'react-dom';
import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  CalendarStateContext,
  DateInput,
  DatePicker as AriaDatePicker,
  DateRangePicker as AriaDateRangePicker,
  DateSegment,
  Dialog as AriaDialog,
  Group,
  Heading,
  I18nProvider,
  RangeCalendar,
  RangeCalendarStateContext,
  type CalendarCellRenderProps,
} from 'react-aria-components';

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
const placeholderFor = (withTime: boolean): DateValue =>
  withTime ? toZoned(today(INDIA_TIME_ZONE), INDIA_TIME_ZONE) : today(INDIA_TIME_ZONE);

/**
 * One part of a date (day, month, year, hour): the part being typed is filled with the brand. At
 * least 24 px wide, a target a finger can hit (WCAG 2.5.8).
 */
const SEGMENT =
  'min-w-6 rounded-sm px-0.5 text-center tabular-nums caret-transparent outline-none transition-colors duration-fast ease-standard data-placeholder:text-foreground-subtle data-focused:bg-brand data-focused:text-brand-foreground data-[type=literal]:min-w-0 data-[type=literal]:px-0 data-[type=literal]:text-foreground-subtle';

/** The box of the parts; while the calendar is open (the focus is in it) it keeps the brand edge. */
const OPEN_BOX =
  'h-auto min-h-12 pe-1 group-data-open/field:border-brand group-data-open/field:ring-4 group-data-open/field:ring-brand/15';

const OPEN_BUTTON =
  'inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground-subtle outline-none transition-colors duration-base ease-standard data-hovered:bg-surface-muted data-hovered:text-brand-text data-pressed:bg-brand-subtle data-focus-visible:focus-ring data-disabled:cursor-not-allowed';

const NAV_BUTTON =
  'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground outline-none transition-[background-color,scale] duration-base ease-standard data-hovered:bg-surface-muted data-pressed:scale-90 data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:opacity-40';

const NATIVE_SELECT =
  'h-9 cursor-pointer rounded-md border border-border-strong bg-surface px-2 text-sm font-medium text-foreground shadow-xs outline-none transition-colors duration-base ease-standard hover:border-foreground-muted focus-visible:focus-ring disabled:cursor-not-allowed';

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
 * Month and year as two native selects (a phone shows its own wheel), so a far date (a date of
 * birth) is two choices, not dozens of presses. Years: `minValue` to `maxValue`, or 100 years back
 * and 10 ahead.
 */
function MonthYear() {
  const state = useCalendarState();
  if (state === null) return null;
  const focused = state.focusedDate;
  const now = today(INDIA_TIME_ZONE);
  const firstYear = state.minValue?.year ?? now.year - 100;
  const lastYear = state.maxValue?.year ?? now.year + 10;
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
  return (
    <div className="flex min-w-0 flex-1 justify-center gap-1.5">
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
    'relative flex size-10 cursor-pointer items-center justify-center text-sm tabular-nums text-foreground outline-none',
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
          range ? 'border-spacing-x-0 border-spacing-y-1' : 'border-spacing-1',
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
      <AriaDialog className="outline-none">{children}</AriaDialog>
    </Floating>
  );
}

/** The time zone after a time: plain text, so typing runs on to the next field. */
function IstMark() {
  return <span className="text-sm text-foreground-muted">IST</span>;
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

interface DateFieldBaseProps {
  /** Always shown above the field (DS-6.11). */
  label: string;
  /** A time too (hour and minute, India time); the value is then an ISO instant. */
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

/** `YYYY-MM-DD` as people read it here: dd/mm/yyyy. */
const showDay = (day: string): string => {
  const [year = '', month = '', date = ''] = day.split('-');
  return `${date}/${month}/${year}`;
};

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
function sharedProps(props: DateFieldBaseProps) {
  const withTime = props.withTime ?? false;
  const unavailable = props.isDateUnavailable;
  return {
    granularity: withTime ? ('minute' as const) : ('day' as const),
    placeholderValue: placeholderFor(withTime),
    shouldForceLeadingZeros: true,
    // As a part, "IST" takes the focus after am or pm and typing stops there; IstMark shows it.
    hideTimeZone: true,
    validationBehavior: 'aria' as const,
    // Without either, react-aria's own checks still count (a day before `minValue`).
    ...(props.isInvalid === undefined
      ? props.errorMessage === undefined
        ? {}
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
    ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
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
  const { value, defaultValue, onChange, name } = props;
  return (
    <I18nProvider locale="en-IN">
      <AriaDatePicker
        {...sharedProps(props)}
        validate={(next) => dayProblem(next, props)}
        {...(value === undefined
          ? {}
          : { value: value === null ? null : toDateValue(value, withTime) })}
        {...(defaultValue === undefined
          ? {}
          : { defaultValue: defaultValue === null ? null : toDateValue(defaultValue, withTime) })}
        onChange={(next: DateValue | null) => {
          onChange?.(next === null ? null : fromDateValue(next, withTime));
        }}
        {...(name === undefined ? {} : { name })}
      >
        <FieldParts
          label={props.label}
          description={props.description}
          errorMessage={props.errorMessage}
          ownErrors
        >
          <Group className={box({ className: OPEN_BOX })}>
            <PartsBox className="gap-x-1.5">
              <DateInput className="flex flex-wrap items-center">
                {(segment) => <DateSegment segment={segment} className={SEGMENT} />}
              </DateInput>
              {withTime ? <IstMark /> : null}
            </PartsBox>
            <AriaButton className={OPEN_BUTTON}>
              <CalendarIcon size={20} />
            </AriaButton>
          </Group>
        </FieldParts>
        <CalendarOverlay title={props.label}>
          <Calendar>
            <CalendarHeader />
            <MonthGrid />
          </Calendar>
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
  const { value, defaultValue, onChange, startName, endName } = props;
  const toRange = (range: DateRange) => ({
    start: toDateValue(range.start, withTime),
    end: toDateValue(range.end, withTime),
  });
  return (
    <I18nProvider locale="en-IN">
      <AriaDateRangePicker
        {...sharedProps(props)}
        // Typed as never empty, but react-aria calls it with null while the field is empty.
        validate={(range: { start: DateValue; end: DateValue } | null) =>
          range === null
            ? null
            : (dayProblem(range.start, props) ??
              dayProblem(range.end, props) ??
              (range.end.compare(range.start) < 0 ? 'The end must not be before the start.' : null))
        }
        {...(value === undefined ? {} : { value: value === null ? null : toRange(value) })}
        {...(defaultValue === undefined
          ? {}
          : { defaultValue: defaultValue === null ? null : toRange(defaultValue) })}
        onChange={(next) => {
          onChange?.(
            next === null
              ? null
              : {
                  start: fromDateValue(next.start, withTime),
                  end: fromDateValue(next.end, withTime),
                },
          );
        }}
        {...(startName === undefined ? {} : { startName })}
        {...(endName === undefined ? {} : { endName })}
      >
        <FieldParts
          label={props.label}
          description={props.description}
          errorMessage={props.errorMessage}
          ownErrors
        >
          <Group className={box({ className: OPEN_BOX })}>
            <PartsBox className="gap-x-2">
              <DateInput slot="start" className="flex flex-wrap items-center">
                {(segment) => <DateSegment segment={segment} className={SEGMENT} />}
              </DateInput>
              {withTime ? <IstMark /> : null}
              <span aria-hidden="true" className="text-foreground-subtle">
                to
              </span>
              <DateInput slot="end" className="flex flex-wrap items-center">
                {(segment) => <DateSegment segment={segment} className={SEGMENT} />}
              </DateInput>
              {withTime ? <IstMark /> : null}
            </PartsBox>
            <AriaButton className={OPEN_BUTTON}>
              <CalendarIcon size={20} />
            </AriaButton>
          </Group>
        </FieldParts>
        <CalendarOverlay title={props.label}>
          <RangeCalendar>
            <CalendarHeader />
            <MonthGrid range />
          </RangeCalendar>
        </CalendarOverlay>
      </AriaDateRangePicker>
    </I18nProvider>
  );
}

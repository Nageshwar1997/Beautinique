import {
  DatePicker,
  DateRangePicker,
  type DatePickerProps,
  type DateRange,
  type DateRangePickerProps,
} from '@beautinique/frontend-components';
import type { FieldValues } from 'react-hook-form';

import { text, useFormControl, type Controlled, type FormProps } from './control.ts';

// The day pickers of a form, in a file of their own: with them comes the calendar, which then loads
// only with the pages that have one (DS-10.9). A day is typed in parts, and from the first digit of
// its year it is a day already (of the year 2): no finished answer, so it does not mark the field
// touched as a choice does. The form checks it when the field is left, or on submit (DS-6.11).

const range = (value: unknown): DateRange | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { start, end } = value as Partial<Record<'start' | 'end', unknown>>;
  return typeof start === 'string' && typeof end === 'string' ? { start, end } : null;
};

export type DateFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<DatePickerProps, FormProps>;

/** A date of a form, as `YYYY-MM-DD` (or an ISO instant with `withTime`). */
export function DateFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: DateFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <DatePicker
      {...props}
      {...field.error}
      name={field.name}
      ref={field.ref}
      value={text(field.value)}
      onChange={field.changePart}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type DateRangeFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<DateRangePickerProps, FormProps>;

/** A from-to range of a form, as `{ start, end }`. */
export function DateRangeFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: DateRangeFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <DateRangePicker
      {...props}
      {...field.error}
      ref={field.ref}
      value={range(field.value)}
      onChange={field.changePart}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

import {
  Checkbox,
  ColorPicker,
  ComboBox,
  DatePicker,
  DateRangePicker,
  HierarchySelect,
  RadioGroup,
  Select,
  type CheckboxProps,
  type ColorPickerProps,
  type ComboBoxProps,
  type DatePickerProps,
  type DateRange,
  type DateRangePickerProps,
  type MultipleHierarchySelectProps,
  type MultipleSelectProps,
  type RadioGroupProps,
  type SingleHierarchySelectProps,
  type SingleSelectProps,
} from '@beautinique/frontend-components';
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';

// The choice controls and pickers of a form: a control of `frontend-components` joined to
// react-hook-form. A choice is a finished answer, so making one also marks the field touched (the
// form checks it then, `mode: 'onTouched'`). Leaving the field marks it too (DS-6.11): a field
// passed over with no choice shows its error then, not only on submit. react-aria does not count
// the focus moving into the field's own list or calendar as leaving it.

interface Controlled<TValues extends FieldValues, TOutput> {
  control: Control<TValues, unknown, TOutput>;
  name: FieldPath<TValues>;
}

type FormProps =
  | 'value'
  | 'defaultValue'
  | 'defaultSelected'
  | 'isSelected'
  | 'onChange'
  | 'onBlur'
  | 'name'
  | 'errorMessage'
  | 'ref';

/** The first control a person can reach in a field (not a hidden input or a hidden `<select>`). */
function firstFocusable(root: HTMLElement): HTMLElement | undefined {
  const reachable = (element: HTMLElement) =>
    element.tabIndex >= 0 &&
    !element.hasAttribute('disabled') &&
    element.closest('[aria-hidden="true"]') === null;
  const inputs = root.querySelectorAll<HTMLElement>('input:not([type="hidden"])');
  const others = root.querySelectorAll<HTMLElement>('button, [role="spinbutton"]');
  return [...inputs].find(reachable) ?? [...others].find(reachable);
}

function useFormControl<TValues extends FieldValues, TOutput>({
  control,
  name,
}: Controlled<TValues, TOutput>) {
  const { field, fieldState } = useController({ control, name });
  const error: { errorMessage?: string } =
    fieldState.error?.message === undefined ? {} : { errorMessage: fieldState.error.message };
  return {
    value: field.value as unknown,
    name: field.name,
    change: (next: unknown) => {
      field.onChange(next);
      field.onBlur();
    },
    blur: field.onBlur,
    // The form moves the focus to the first wrong field: here, the field's first control.
    ref: (element: HTMLElement | null) => {
      field.ref(element === null ? null : { focus: () => firstFocusable(element)?.focus() });
    },
    isDisabled: field.disabled ?? false,
    error,
  };
}

// An empty text is no choice yet (a form's default), as null is.
const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const range = (value: unknown): DateRange | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { start, end } = value as Partial<Record<'start' | 'end', unknown>>;
  return typeof start === 'string' && typeof end === 'string' ? { start, end } : null;
};

export type CheckboxFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<CheckboxProps, FormProps>;

/** A checkbox of a form, its value `true` or `false` (the terms, "keep me signed in"). */
export function CheckboxFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: CheckboxFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <Checkbox
      {...props}
      {...field.error}
      name={field.name}
      ref={field.ref}
      isSelected={field.value === true}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type RadioGroupFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<RadioGroupProps, FormProps>;

/** One choice out of a few of a form; its options are `<Radio>`s. */
export function RadioGroupFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: RadioGroupFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <RadioGroup
      {...props}
      {...field.error}
      name={field.name}
      ref={field.ref}
      value={text(field.value)}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type SelectFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<SingleSelectProps, FormProps | 'selectionMode'>;

/** A Select of a form: one value, or null. */
export function SelectFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: SelectFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <Select
      {...props}
      {...field.error}
      name={field.name}
      ref={field.ref}
      value={text(field.value)}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type MultiSelectFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<MultipleSelectProps, FormProps | 'selectionMode'>;

/** A Select of a form with several choices: a list of values. */
export function MultiSelectFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: MultiSelectFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <Select
      {...props}
      {...field.error}
      selectionMode="multiple"
      name={field.name}
      ref={field.ref}
      value={texts(field.value)}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type ComboBoxFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<ComboBoxProps, FormProps>;

/** A ComboBox of a form: one option out of a long list or a server search. */
export function ComboBoxFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: ComboBoxFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <ComboBox
      {...props}
      {...field.error}
      name={field.name}
      ref={field.ref}
      value={text(field.value)}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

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
      onChange={field.change}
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
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type ColorFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<ColorPickerProps, FormProps>;

/** A colour of a form, as `#RRGGBB`. */
export function ColorFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: ColorFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <ColorPicker
      {...props}
      {...field.error}
      name={field.name}
      ref={field.ref}
      value={text(field.value)}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type HierarchyFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<SingleHierarchySelectProps, FormProps | 'selectionMode'>;

/** A HierarchySelect of a form: one option of a tree, or null. */
export function HierarchyFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: HierarchyFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <HierarchySelect
      {...props}
      {...field.error}
      name={field.name}
      ref={field.ref}
      value={text(field.value)}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type MultiHierarchyFormFieldProps<
  TValues extends FieldValues,
  TOutput = TValues,
> = Controlled<TValues, TOutput> & Omit<MultipleHierarchySelectProps, FormProps | 'selectionMode'>;

/** A HierarchySelect of a form with several choices: a list of values. */
export function MultiHierarchyFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: MultiHierarchyFormFieldProps<TValues, TOutput>) {
  const field = useFormControl({ control, name });
  return (
    <HierarchySelect
      {...props}
      {...field.error}
      selectionMode="multiple"
      name={field.name}
      ref={field.ref}
      value={texts(field.value)}
      onChange={field.change}
      onBlur={field.blur}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

import {
  Checkbox,
  ColorPicker,
  ComboBox,
  HierarchySelect,
  RadioGroup,
  Select,
  type CheckboxProps,
  type ColorPickerProps,
  type ComboBoxProps,
  type MultipleHierarchySelectProps,
  type MultipleSelectProps,
  type RadioGroupProps,
  type SingleHierarchySelectProps,
  type SingleSelectProps,
} from '@beautinique/frontend-components';
import type { FieldValues } from 'react-hook-form';

import { text, useFormControl, type Controlled, type FormProps } from './control.ts';

// The choice controls and pickers of a form (`control.ts`); the day pickers are in `dates.tsx`.

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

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

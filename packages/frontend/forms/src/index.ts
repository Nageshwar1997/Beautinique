// Forms of every app (D-498): react-hook-form for the state, zod for the checks, the fields of
// `frontend-components` for the look, and the server's errors put where they belong.
export const PACKAGE_NAME = '@beautinique/frontend-forms';

export { issuesToErrors, zodResolver } from './resolver.ts';
export {
  Form,
  SubmitButton,
  useZodForm,
  type FormProps,
  type SubmitButtonProps,
  type ZodForm,
} from './form.tsx';
export {
  CodeFormField,
  PasswordFormField,
  TextAreaFormField,
  TextFormField,
  type CodeFormFieldProps,
  type PasswordFormFieldProps,
  type TextAreaFormFieldProps,
  type TextFormFieldProps,
} from './fields.tsx';
export {
  CheckboxFormField,
  ColorFormField,
  ComboBoxFormField,
  HierarchyFormField,
  MultiHierarchyFormField,
  MultiSelectFormField,
  RadioGroupFormField,
  SelectFormField,
  type CheckboxFormFieldProps,
  type ColorFormFieldProps,
  type ComboBoxFormFieldProps,
  type HierarchyFormFieldProps,
  type MultiHierarchyFormFieldProps,
  type MultiSelectFormFieldProps,
  type RadioGroupFormFieldProps,
  type SelectFormFieldProps,
} from './controls.tsx';
export {
  DateFormField,
  DateRangeFormField,
  type DateFormFieldProps,
  type DateRangeFormFieldProps,
} from './dates.tsx';
export { LoadNewValues, useOpened, type Opened, type OpenedOptions } from './opened.tsx';
export { ErrorSummary, FormError, applyServerErrors, type ServerFormError } from './errors.tsx';

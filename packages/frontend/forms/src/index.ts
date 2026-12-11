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
  TextFormField,
  type CodeFormFieldProps,
  type PasswordFormFieldProps,
  type TextFormFieldProps,
} from './fields.tsx';
export { ErrorSummary, FormError, applyServerErrors, type ServerFormError } from './errors.tsx';

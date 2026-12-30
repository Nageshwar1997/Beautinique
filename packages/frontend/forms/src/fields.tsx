import {
  CodeInput,
  PasswordField,
  TextArea,
  TextField,
  type CodeInputProps,
  type PasswordFieldProps,
  type TextAreaProps,
  type TextFieldProps,
} from '@beautinique/frontend-components';
import { useRef } from 'react';
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';

// The form's fields: a field of `frontend-components` joined to react-hook-form. `control` gives
// the field its type, so a wrong `name` does not compile.

interface Controlled<TValues extends FieldValues, TOutput> {
  control: Control<TValues, unknown, TOutput>;
  name: FieldPath<TValues>;
}

type BaseProps = 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'name' | 'errorMessage';

function useField<TValues extends FieldValues, TOutput>({
  control,
  name,
}: Controlled<TValues, TOutput>) {
  const { field, fieldState } = useController({ control, name });
  const value: unknown = field.value;
  return {
    value: typeof value === 'string' ? value : '',
    name: field.name,
    onChange: field.onChange as (value: string) => void,
    onBlur: field.onBlur,
    inputRef: field.ref,
    isDisabled: field.disabled ?? false,
    ...(fieldState.error?.message === undefined ? {} : { errorMessage: fieldState.error.message }),
  };
}

export type TextFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<TextFieldProps, BaseProps | 'inputRef'>;

/** A text field of a form: its value, its check on blur and its error come from the form. */
export function TextFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: TextFormFieldProps<TValues, TOutput>) {
  const field = useField({ control, name });
  return <TextField {...props} {...field} isDisabled={props.isDisabled ?? field.isDisabled} />;
}

export type TextAreaFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<TextAreaProps, BaseProps | 'textAreaRef'>;

/** A text of a few lines of a form, with its count. */
export function TextAreaFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: TextAreaFormFieldProps<TValues, TOutput>) {
  const { inputRef, ...field } = useField({ control, name });
  return (
    <TextArea
      {...props}
      {...field}
      textAreaRef={inputRef}
      isDisabled={props.isDisabled ?? field.isDisabled}
    />
  );
}

export type PasswordFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<PasswordFieldProps, BaseProps | 'inputRef'>;

/** A password of a form, with its show button. */
export function PasswordFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  ...props
}: PasswordFormFieldProps<TValues, TOutput>) {
  const field = useField({ control, name });
  return <PasswordField {...props} {...field} isDisabled={props.isDisabled ?? field.isDisabled} />;
}

export type CodeFormFieldProps<TValues extends FieldValues, TOutput = TValues> = Controlled<
  TValues,
  TOutput
> &
  Omit<CodeInputProps, BaseProps | 'inputRef' | 'onComplete'> & {
    /** Send the form once all the digits are in, typed or pasted (DS-6.2). */
    submitOnComplete?: boolean;
  };

/** A one-time code of a form; it can send the form by itself when complete. */
export function CodeFormField<TValues extends FieldValues, TOutput = TValues>({
  control,
  name,
  submitOnComplete = false,
  ...props
}: CodeFormFieldProps<TValues, TOutput>) {
  const { inputRef, ...field } = useField({ control, name });
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <CodeInput
      {...props}
      {...field}
      isDisabled={props.isDisabled ?? field.isDisabled}
      inputRef={(element) => {
        input.current = element;
        inputRef(element);
      }}
      onComplete={() => {
        // After react-hook-form has the last digit.
        if (submitOnComplete) queueMicrotask(() => input.current?.form?.requestSubmit());
      }}
    />
  );
}

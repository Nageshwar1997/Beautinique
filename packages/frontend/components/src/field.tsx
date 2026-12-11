import { ErrorIcon, EyeIcon, EyeOffIcon } from '@beautinique/frontend-icons';
import { useState, type ReactNode, type Ref } from 'react';
import {
  FieldError,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';

import { IconButton } from './button.tsx';
import { cn, tv } from './merge.ts';

/** The parts of a field (DS-6.11): a label always in sight, the input, a hint and the error. */
export const fieldStyles = tv({
  slots: {
    root: 'group flex flex-col gap-1.5',
    label: 'w-fit text-sm font-medium text-foreground',
    input: [
      'h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface px-3 text-base text-foreground',
      'placeholder:text-foreground-subtle',
      'transition-[border-color,box-shadow] duration-fast ease-standard outline-none',
      'data-hovered:border-foreground-muted data-focused:border-brand data-focused:focus-ring',
      'data-invalid:border-error data-disabled:cursor-not-allowed data-disabled:opacity-50',
    ],
    description: 'text-sm text-foreground-muted',
    error: 'flex items-start gap-1.5 text-sm text-error',
  },
});

const { root, label: labelStyle, input, description: descriptionStyle, error } = fieldStyles();

export interface TextFieldProps extends Omit<AriaTextFieldProps, 'children' | 'className'> {
  /** Always shown above the input; a placeholder never stands in for it (DS-6.11). */
  label: string;
  /** A hint under the label, such as the format. */
  description?: ReactNode;
  /** The field's error. Given, the field is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  placeholder?: string;
  className?: string;
  /** Classes for the input itself. */
  inputClassName?: string;
  /** The input element, so a form can move the focus to it. */
  inputRef?: Ref<HTMLInputElement>;
}

/** One error line with its icon, so the error is not told by color alone (WCAG 1.4.1). */
function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <FieldError className={error()}>
      <ErrorIcon size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </FieldError>
  );
}

/**
 * The fields share this frame: react-aria's text field joins the label, the hint and the error to
 * the input (`aria-describedby`, with any given from outside). The checks are the form's (zod,
 * DS-6.11), so the browser's own messages stay off (`validationBehavior="aria"`).
 */
function FieldFrame({
  label,
  description,
  errorMessage,
  className,
  isInvalid,
  children,
  ...props
}: Omit<TextFieldProps, 'placeholder' | 'inputClassName' | 'inputRef'> & { children: ReactNode }) {
  return (
    <AriaTextField
      validationBehavior="aria"
      {...props}
      isInvalid={isInvalid ?? errorMessage !== undefined}
      className={root({ className })}
    >
      <Label className={labelStyle()}>{label}</Label>
      {description === undefined ? null : (
        <Text slot="description" className={descriptionStyle()}>
          {description}
        </Text>
      )}
      {children}
      {errorMessage === undefined ? null : <ErrorLine>{errorMessage}</ErrorLine>}
    </AriaTextField>
  );
}

/** A text input with its label (email, name, search words). Inputs are 16 px, so a phone never zooms. */
export function TextField({ placeholder, inputClassName, inputRef, ...props }: TextFieldProps) {
  return (
    <FieldFrame {...props}>
      <Input
        ref={inputRef}
        {...(placeholder === undefined ? {} : { placeholder })}
        className={input({ className: inputClassName })}
      />
    </FieldFrame>
  );
}

export interface PasswordFieldProps extends Omit<
  TextFieldProps,
  'type' | 'autoComplete' | 'inputMode'
> {
  /**
   * Which password: the account's own (`current`) or a new one being set (`new`), so a password
   * manager fills or offers to save it (DS-8.9). @default 'current'
   */
  purpose?: 'current' | 'new';
}

/**
 * A password with a show and hide button (DS-6.2, DS-10.4). Paste and password managers work: no
 * event is blocked, and the browser's autocomplete says which password this is.
 */
export function PasswordField({
  purpose = 'current',
  placeholder,
  inputClassName,
  inputRef,
  ...props
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <FieldFrame
      {...props}
      type={visible ? 'text' : 'password'}
      autoComplete={purpose === 'new' ? 'new-password' : 'current-password'}
    >
      <div className="relative">
        <Input
          ref={inputRef}
          {...(placeholder === undefined ? {} : { placeholder })}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={input({ className: cn('pe-12', inputClassName) })}
        />
        <IconButton
          label={visible ? 'Hide password' : 'Show password'}
          icon={visible ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
          size="sm"
          className="absolute end-1 top-1"
          isDisabled={props.isDisabled ?? false}
          onPress={() => {
            setVisible((shown) => !shown);
          }}
        />
      </div>
    </FieldFrame>
  );
}

export interface CodeInputProps extends Omit<
  TextFieldProps,
  'type' | 'inputMode' | 'autoComplete' | 'value' | 'defaultValue' | 'onChange' | 'maxLength'
> {
  /** How many digits. @default 6 */
  length?: number;
  value?: string;
  defaultValue?: string;
  /** Only the digits, at most `length` of them. */
  onChange?: (code: string) => void;
  /** Called once all the digits are in, typed or pasted. */
  onComplete?: (code: string) => void;
}

/**
 * A one-time code in one field (DS-6.2): the number keyboard on a phone, the code from an SMS-free
 * autofill (`one-time-code`), and a whole code pasted at once, spaces or dashes and all.
 */
export function CodeInput({
  length = 6,
  value,
  defaultValue,
  onChange,
  onComplete,
  placeholder,
  inputClassName,
  inputRef,
  ...props
}: CodeInputProps) {
  const [own, setOwn] = useState(defaultValue ?? '');
  const current = value ?? own;
  const change = (typed: string) => {
    const code = typed.replace(/\D/g, '').slice(0, length);
    if (value === undefined) setOwn(code);
    onChange?.(code);
    if (code.length === length && code !== current) onComplete?.(code);
  };
  return (
    <FieldFrame
      {...props}
      value={current}
      onChange={change}
      inputMode="numeric"
      autoComplete="one-time-code"
    >
      <Input
        ref={inputRef}
        {...(placeholder === undefined ? {} : { placeholder })}
        pattern="[0-9]*"
        className={input({
          className: cn(
            'h-14 ps-[0.4em] text-center font-mono text-2xl tracking-[0.4em] tabular-nums',
            inputClassName,
          ),
        })}
      />
    </FieldFrame>
  );
}

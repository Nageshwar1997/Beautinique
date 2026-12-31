import { ErrorIcon, EyeIcon, EyeOffIcon } from '@beautinique/frontend-icons';
import { m } from 'motion/react';
import {
  Fragment,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from 'react';
import {
  FieldError,
  Group,
  Input,
  Label,
  Text,
  TextArea as AriaTextArea,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';

import { IconButton } from './button.tsx';
import { cn, tv } from './merge.ts';
import { useMotionPreset, useReducedMotionWish } from './provider.tsx';

/**
 * The parts of a field (DS-6.11): a label always in sight, the box with the input, a hint and the
 * error. The box draws the field: a strong edge (3:1, WCAG 1.4.11), a little depth, and on focus
 * the brand edge with a soft ring of the same color (red when the field is wrong). Focus from the
 * keyboard, and any focus with high contrast, adds the full focus ring (DS-8.3, DS-3.6).
 *
 * A field is two parts, the head (the label and its hint) and the body (the box, then the error).
 * Directly in a `FieldRow` the field shares the row's two tracks (CSS subgrid), so the boxes of
 * fields side by side line up however long a hint is.
 */
export const fieldStyles = tv({
  slots: {
    root: [
      'flex flex-col gap-1.5',
      '[[data-field-row]>&]:row-span-2 [[data-field-row]>&]:grid [[data-field-row]>&]:grid-rows-subgrid',
    ],
    head: 'flex flex-col gap-1.5',
    body: 'flex flex-col gap-1.5',
    label: 'w-fit text-sm font-medium text-foreground',
    box: [
      'group/box relative flex h-12 w-full items-center gap-2.5 rounded-md border border-border-strong bg-surface px-3.5 text-foreground shadow-xs',
      'transition-[border-color,box-shadow,background-color] duration-base ease-standard',
      'data-hovered:border-foreground-muted',
      'data-focus-within:border-brand data-focus-within:ring-4 data-focus-within:ring-brand/15',
      'data-invalid:border-error data-invalid:data-focus-within:border-error data-invalid:data-focus-within:ring-error/15',
      // The input's or a date part's own keyboard focus (react-aria: typing after a click is not it),
      // so a button inside the box keeps only its own ring.
      'has-[input[data-focus-visible],[role=spinbutton][data-focus-visible]]:focus-ring',
      'contrast-more:data-focus-within:focus-ring',
      'data-disabled:cursor-not-allowed data-disabled:bg-surface-muted data-disabled:opacity-60',
    ],
    input: [
      'h-full w-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none',
      'placeholder:text-foreground-subtle data-disabled:cursor-not-allowed',
    ],
    icon: [
      'inline-flex shrink-0 text-foreground-subtle transition-colors duration-base ease-standard',
      'group-data-focus-within/box:text-brand group-data-invalid/box:text-error',
    ],
    description: 'text-sm text-foreground-muted',
    error: 'flex items-start gap-1.5 text-sm text-error',
  },
});

const {
  root,
  head,
  body,
  label: labelStyle,
  box,
  input,
  icon: iconStyle,
  description: descriptionStyle,
  error,
} = fieldStyles();

export interface FieldRowProps {
  /** The columns, such as `md:grid-cols-3`; on one column the fields stack. */
  className?: string;
  /** The fields, each directly in the row. */
  children: ReactNode;
}

/**
 * Fields side by side whose boxes line up (DS-6.11): a longer hint under one label, or an error
 * under one box, moves none of the other boxes. Each field directly in it takes two of the row's
 * tracks, its head and its body (CSS subgrid).
 *
 * ```tsx
 * <FieldRow className="md:grid-cols-3">
 *   <TextField label="Account id" description="Only what this account did." />
 *   <TextField label="Request id" description="Only this request, every day searched." />
 * </FieldRow>
 * ```
 */
export function FieldRow({ className, children }: FieldRowProps) {
  return (
    <div data-field-row="" className={cn('grid gap-4', className)}>
      {children}
    </div>
  );
}

export interface TextFieldProps extends Omit<AriaTextFieldProps, 'children' | 'className'> {
  /** Always shown above the input; a placeholder never stands in for it (DS-6.11). */
  label: string;
  /** A hint under the label, such as the format. */
  description?: ReactNode;
  /** The field's error. Given, the field is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  placeholder?: string;
  /** An icon at the start of the box, from `@beautinique/frontend-icons` (decorative). */
  startIcon?: ReactNode;
  className?: string;
  /** Classes for the input itself. */
  inputClassName?: string;
  /** The input element, so a form can move the focus to it. */
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * One error line with its icon, so the error is not told by color alone (WCAG 1.4.1). It comes in
 * with a short fade and rise (`transform` and `opacity`, DS-4.11).
 */
export function ErrorLine({ children }: { children: ReactNode }) {
  const preset = useMotionPreset();
  return (
    <m.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={preset.enter}>
      <FieldError className={error()}>
        <ErrorIcon size={16} className="mt-0.5 shrink-0" />
        <span>{children}</span>
      </FieldError>
    </m.div>
  );
}

/** What `Field` hands its control, to join it to the label, the hint and the error. */
export interface FieldControlProps {
  id: string;
  'aria-labelledby': string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  'aria-required'?: true;
}

export interface FieldProps {
  /** Always shown above the control; a placeholder never stands in for it (DS-6.11). */
  label: string;
  /** A hint under the label, such as the format. */
  description?: ReactNode;
  /** The field's error. Given, the control is invalid and described by it. */
  errorMessage?: ReactNode;
  isRequired?: boolean;
  /** The control's id; one is made when left out. */
  id?: string;
  className?: string;
  /** Draws the control with the props that join it to the label, the hint and the error. */
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * The label, the hint and the error of the other fields around a control of an app's own (a
 * slider, a rating), joined to it for screen readers: labelled by the label, described by the
 * hint and the error, invalid when there is one.
 *
 * ```tsx
 * <Field label="Shade strength" description="1 is the lightest." errorMessage={error}>
 *   {(control) => <input type="range" {...control} />}
 * </Field>
 * ```
 */
export function Field({
  label,
  description,
  errorMessage,
  isRequired = false,
  id,
  className,
  children,
}: FieldProps) {
  const preset = useMotionPreset();
  const own = useId();
  const controlId = id ?? own;
  const labelId = `${controlId}-label`;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const invalid = errorMessage !== undefined;
  const describedBy = [description === undefined ? '' : hintId, invalid ? errorId : '']
    .filter((part) => part !== '')
    .join(' ');
  return (
    <div className={root({ className })}>
      <div className={head()}>
        <label id={labelId} htmlFor={controlId} className={labelStyle()}>
          {label}
        </label>
        {description === undefined ? null : (
          <p id={hintId} className={descriptionStyle()}>
            {description}
          </p>
        )}
      </div>
      <div className={body()}>
        {children({
          id: controlId,
          'aria-labelledby': labelId,
          ...(describedBy === '' ? {} : { 'aria-describedby': describedBy }),
          ...(invalid ? { 'aria-invalid': true as const } : {}),
          ...(isRequired ? { 'aria-required': true as const } : {}),
        })}
        {invalid ? (
          <m.p
            id={errorId}
            className={error()}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={preset.enter}
          >
            <ErrorIcon size={16} className="mt-0.5 shrink-0" />
            <span>{errorMessage}</span>
          </m.p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The errors a field finds itself (a day before the first allowed one), in its own English words,
 * when the form gave none: shown while the field is invalid.
 */
function OwnErrors() {
  return (
    <FieldError className={error()}>
      {({ validationErrors }) =>
        validationErrors.length === 0 ? null : (
          <>
            <ErrorIcon size={16} className="mt-0.5 shrink-0" />
            <span>{validationErrors.join(' ')}</span>
          </>
        )
      }
    </FieldError>
  );
}

export interface FieldPartsProps {
  label: string;
  description?: ReactNode | undefined;
  errorMessage?: ReactNode | undefined;
  /** Show the field's own errors when the form gave none (the date pickers). */
  ownErrors?: boolean;
  children: ReactNode;
}

/**
 * The label, the hint and the error around a control, inside any react-aria field: the field
 * joins them to its control by itself (`aria-labelledby`, `aria-describedby`).
 */
export function FieldParts({
  label,
  description,
  errorMessage,
  ownErrors = false,
  children,
}: FieldPartsProps) {
  return (
    <>
      <div className={head()}>
        <Label className={labelStyle()}>{label}</Label>
        {description === undefined ? null : (
          <Text slot="description" className={descriptionStyle()}>
            {description}
          </Text>
        )}
      </div>
      <div className={body()}>
        {children}
        {errorMessage !== undefined ? (
          <ErrorLine>{errorMessage}</ErrorLine>
        ) : ownErrors ? (
          <OwnErrors />
        ) : null}
      </div>
    </>
  );
}

/**
 * The fields share this frame: react-aria's text field joins the label, the hint and the error to
 * the input (`aria-describedby`, with any given from outside), and tells the box whether the
 * field is wrong or off. The checks are the form's (zod, DS-6.11), so the browser's own messages
 * stay off (`validationBehavior="aria"`).
 */
function FieldFrame({
  label,
  description,
  errorMessage,
  className,
  isInvalid,
  children,
  ...props
}: Omit<TextFieldProps, 'placeholder' | 'inputClassName' | 'inputRef' | 'startIcon'> & {
  children: ReactNode;
}) {
  return (
    <AriaTextField
      validationBehavior="aria"
      {...props}
      isInvalid={isInvalid ?? errorMessage !== undefined}
      className={root({ className })}
    >
      <FieldParts label={label} description={description} errorMessage={errorMessage}>
        {children}
      </FieldParts>
    </AriaTextField>
  );
}

function StartIcon({ children }: { children: ReactNode }) {
  return children === undefined ? null : <span className={iconStyle()}>{children}</span>;
}

/** A text input with its label (email, name, search words). Inputs are 16 px, so a phone never zooms. */
export function TextField({
  placeholder,
  startIcon,
  inputClassName,
  inputRef,
  ...props
}: TextFieldProps) {
  return (
    <FieldFrame {...props}>
      <Group className={box()}>
        <StartIcon>{startIcon}</StartIcon>
        <Input
          ref={inputRef}
          {...(placeholder === undefined ? {} : { placeholder })}
          className={input({ className: inputClassName })}
        />
      </Group>
    </FieldFrame>
  );
}

export interface TextAreaProps extends Omit<TextFieldProps, 'startIcon' | 'inputRef' | 'type'> {
  /** The most characters it takes; the count under the box says how many are used (DS-6.2). */
  maxLength: number;
  /** The lines it shows before it scrolls; the person can make it taller. @default 3 */
  rows?: number;
  /** The text area itself, so a form can move the focus to it. */
  textAreaRef?: Ref<HTMLTextAreaElement>;
}

/**
 * A few lines of text with its label and a count of the characters used, such as why a record is
 * read (DS-6.2). The count is plain text under the box, not read out at every key.
 */
export function TextArea({
  placeholder,
  inputClassName,
  textAreaRef,
  rows = 3,
  maxLength,
  onChange,
  ...props
}: TextAreaProps) {
  const [own, setOwn] = useState(props.defaultValue ?? '');
  const used = (props.value ?? own).length;
  return (
    <FieldFrame
      {...props}
      maxLength={maxLength}
      onChange={(text) => {
        setOwn(text);
        onChange?.(text);
      }}
    >
      <Group className={box({ className: 'h-auto items-start py-2.5' })}>
        <AriaTextArea
          ref={textAreaRef}
          rows={rows}
          {...(placeholder === undefined ? {} : { placeholder })}
          className={input({ className: cn('h-auto resize-y leading-6', inputClassName) })}
        />
      </Group>
      <p className={descriptionStyle({ className: 'self-end tabular-nums' })}>
        {used} / {maxLength}
      </p>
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
 * A password with a show and hide button inside the box (DS-6.2, DS-10.4). Paste and password
 * managers work: no event is blocked, and the browser's autocomplete says which password this is.
 */
export function PasswordField({
  purpose = 'current',
  placeholder,
  startIcon,
  inputClassName,
  inputRef,
  ...props
}: PasswordFieldProps) {
  const preset = useMotionPreset();
  const [visible, setVisible] = useState(false);
  return (
    <FieldFrame
      {...props}
      type={visible ? 'text' : 'password'}
      autoComplete={purpose === 'new' ? 'new-password' : 'current-password'}
    >
      <Group className={box({ className: 'pe-1' })}>
        <StartIcon>{startIcon}</StartIcon>
        <Input
          ref={inputRef}
          {...(placeholder === undefined ? {} : { placeholder })}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={input({ className: inputClassName })}
        />
        <IconButton
          label={visible ? 'Hide password' : 'Show password'}
          icon={
            <m.span
              key={visible ? 'hide' : 'show'}
              className="inline-flex"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={preset.pop}
            >
              {visible ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
            </m.span>
          }
          size="sm"
          className="text-foreground-muted data-hovered:text-foreground"
          isDisabled={props.isDisabled ?? false}
          onPress={() => {
            setVisible((shown) => !shown);
          }}
        />
      </Group>
    </FieldFrame>
  );
}

export interface CodeInputProps extends Omit<
  TextFieldProps,
  | 'type'
  | 'inputMode'
  | 'autoComplete'
  | 'value'
  | 'defaultValue'
  | 'onChange'
  | 'maxLength'
  | 'placeholder'
  | 'startIcon'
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

/** One box of the code, drawn over by the one real input. */
const codeBoxStyles = tv({
  base: [
    'relative flex h-14 max-w-14 min-w-0 flex-1 items-center justify-center rounded-md border border-border-strong bg-surface shadow-xs',
    'text-2xl font-semibold text-foreground tabular-nums',
    'transition-[border-color,box-shadow,background-color,scale] duration-base ease-standard',
  ],
  variants: {
    filled: { true: 'border-foreground-muted' },
    // With the focus from the keyboard (react-aria's Input: not after a click and typing), the full
    // focus ring too (DS-8.3).
    active: {
      true: 'scale-104 border-brand ring-4 ring-brand/15 group-has-[input[data-focus-visible]]/code:focus-ring',
    },
    selected: { true: 'bg-brand-subtle' },
    invalid: { true: 'border-error' },
    disabled: { true: 'bg-surface-muted opacity-60' },
  },
  compoundVariants: [
    { active: true, invalid: true, className: 'border-error ring-error/15' },
    { active: false, invalid: false, className: 'group-hover/code:border-foreground-muted' },
  ],
});

/** The digits of a typed, pasted or filled-in code: spaces, dashes and letters dropped. */
function digitsOf(text: string, length: number): string {
  return text.replace(/\D/g, '').slice(0, length);
}

/** The blinking caret of the empty box that takes the next digit; still with reduced motion. */
function Caret() {
  const reduced = useReducedMotionWish();
  return (
    <m.span
      className="h-7 w-0.5 rounded-full bg-brand"
      {...(reduced
        ? {}
        : {
            animate: { opacity: [1, 1, 0, 0] },
            transition: {
              duration: 1.1,
              times: [0, 0.5, 0.5, 1],
              repeat: Infinity,
              ease: 'linear',
            },
          })}
    />
  );
}

/**
 * A one-time code (DS-6.2): a box for each digit, over one real input, so it stays one field for
 * screen readers, paste, the number keyboard (`inputmode="numeric"`) and the browser's
 * `one-time-code` fill-in, a whole code with spaces or dashes included. The box under the caret
 * shows it, a range of the code shows selected, and each digit pops in (DS-4.11). For 6 or 8
 * digits the boxes split in two halves, easier to read back.
 */
export function CodeInput({
  length = 6,
  value,
  defaultValue,
  onChange,
  onComplete,
  onFocus,
  onBlur,
  inputClassName,
  inputRef,
  ...props
}: CodeInputProps) {
  const preset = useMotionPreset();
  const [own, setOwn] = useState(() => digitsOf(defaultValue ?? '', length));
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState<readonly [number, number]>([0, 0]);
  const current = digitsOf(value ?? own, length);
  const half = length >= 6 && length % 2 === 0 ? length / 2 : 0;
  const gaps = length - 1 + (half > 0 ? 1 : 0);

  const change = (typed: string) => {
    const code = digitsOf(typed, length);
    if (value === undefined) setOwn(code);
    onChange?.(code);
    if (code.length === length && code !== current) onComplete?.(code);
  };
  const readSelection = (event: SyntheticEvent<HTMLInputElement>) => {
    const { selectionStart, selectionEnd, value: text } = event.currentTarget;
    setSelection([selectionStart ?? text.length, selectionEnd ?? text.length]);
  };
  // What was typed still has its letters and spaces here: the caret goes after the digits that stay
  // before it, the drawn one and, once the input has only the digits, the real one.
  const typedCaret = useRef<{ input: HTMLInputElement; at: number }>(undefined);
  const readTyped = (event: SyntheticEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const at = digitsOf(input.value.slice(0, input.selectionStart ?? undefined), length).length;
    typedCaret.current = { input, at };
    setSelection([at, at]);
  };
  useLayoutEffect(() => {
    const typed = typedCaret.current;
    typedCaret.current = undefined;
    if (typed === undefined || typed.input.selectionStart === typed.at) return;
    typed.input.setSelectionRange(typed.at, typed.at);
  }, [selection]);
  // A tap or a click lands on a box, but the code is typed at its end.
  const caretToEnd = (element: HTMLInputElement) => {
    const end = element.value.length;
    element.setSelectionRange(end, end);
    setSelection([end, end]);
  };

  const [start, end] = selection;
  const caret = start === end ? Math.min(start, length - 1) : -1;
  const invalid = props.isInvalid ?? props.errorMessage !== undefined;
  const disabled = props.isDisabled ?? false;

  return (
    <FieldFrame
      {...props}
      value={current}
      onChange={change}
      inputMode="numeric"
      autoComplete="one-time-code"
      onFocus={(event: FocusEvent<HTMLInputElement>) => {
        setFocused(true);
        caretToEnd(event.target);
        onFocus?.(event);
      }}
      onBlur={(event: FocusEvent<HTMLInputElement>) => {
        setFocused(false);
        onBlur?.(event);
      }}
    >
      <div
        className="group/code relative flex w-full items-center gap-2"
        style={{
          maxWidth: `calc(${String(length)} * 3.5rem + ${String(gaps)} * 0.5rem${half > 0 ? ' + 0.75rem' : ''})`,
        }}
      >
        {Array.from({ length }, (_, index) => {
          const digit = current[index];
          const active = focused && index === caret;
          const selected = focused && start !== end && index >= start && index < end;
          return (
            <Fragment key={index}>
              {index === half && half > 0 ? (
                <span
                  aria-hidden="true"
                  data-code-split=""
                  className="h-0.5 w-3 shrink-0 rounded-full bg-border-strong"
                />
              ) : null}
              <span
                aria-hidden="true"
                data-code-box=""
                data-active={active || undefined}
                data-selected={selected || undefined}
                className={codeBoxStyles({
                  filled: digit !== undefined,
                  active,
                  selected,
                  invalid,
                  disabled,
                })}
              >
                {digit === undefined ? (
                  active ? (
                    <Caret />
                  ) : null
                ) : (
                  <m.span
                    key={digit}
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={preset.pop}
                  >
                    {digit}
                  </m.span>
                )}
              </span>
            </Fragment>
          );
        })}
        <Input
          ref={inputRef}
          pattern="[0-9]*"
          // A code filled in by the browser or pasted comes without keys: read the caret then too.
          onSelect={readSelection}
          onInput={readTyped}
          onClick={(event) => {
            caretToEnd(event.currentTarget);
          }}
          // Over the boxes and unseen: taps land on it, its own text and caret are not drawn. It
          // has no `maxLength`, so a pasted " 123 456" keeps every digit before they are counted.
          className={cn(
            'absolute inset-0 h-full w-full cursor-text bg-transparent text-base text-transparent caret-transparent opacity-0 outline-none selection:bg-transparent data-disabled:cursor-not-allowed',
            inputClassName,
          )}
        />
      </div>
    </FieldFrame>
  );
}

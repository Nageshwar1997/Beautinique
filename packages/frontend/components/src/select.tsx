import { ChevronDownIcon, CloseIcon, SearchIcon } from '@beautinique/frontend-icons';
import { useContext, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import {
  Button as AriaButton,
  ButtonContext,
  ComboBox as AriaComboBox,
  ComboBoxStateContext,
  Group,
  Input,
  ListBox,
  Select as AriaSelect,
  SelectStateContext,
  SelectValue,
  type Key,
  type SelectProps as AriaSelectProps,
} from 'react-aria-components';

import { IconButton, TOUCH_TARGET } from './button.tsx';
import { FieldParts, fieldStyles } from './field.tsx';
import { cn } from './merge.ts';
import {
  CHEVRON,
  EmptyList,
  LIST_BOX,
  OptionRow,
  triggerStyles,
  type PickerOption,
} from './picker.tsx';
import { Floating } from './popover.tsx';
import { Spinner } from './spinner.tsx';

export type { PickerOption } from './picker.tsx';

const { root, box, input, icon } = fieldStyles();

type Row = PickerOption & { id: string };

/** Each option keyed by its value, so a list that changes while open keeps its rows' ids. */
const keyed = (options: readonly PickerOption[]): Row[] =>
  options.map((option) => ({ ...option, id: option.value }));

interface SelectBaseProps {
  /** Always shown above the field (DS-6.11). */
  label: string;
  options: readonly PickerOption[];
  /** What the field says while nothing is chosen. @default 'Select an option' */
  placeholder?: string;
  description?: ReactNode;
  /** The error. Given, the field is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  isInvalid?: boolean;
  isRequired?: boolean;
  isDisabled?: boolean;
  /** Sends the value with a native form (a hidden `<select>`). */
  name?: string;
  autoFocus?: boolean;
  id?: string;
  onOpenChange?: (isOpen: boolean) => void;
  onBlur?: () => void;
  /** Classes of the outer element (label, field, hint, error). */
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export interface SingleSelectProps extends SelectBaseProps {
  selectionMode?: 'single';
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
  /** A button that empties the field, for one that may stay empty. */
  isClearable?: boolean;
}

export interface MultipleSelectProps extends SelectBaseProps {
  /** Several choices: the list stays open and each option has a box. */
  selectionMode: 'multiple';
  value?: readonly string[];
  defaultValue?: readonly string[];
  onChange?: (value: string[]) => void;
  isClearable?: never;
}

export type SelectProps = SingleSelectProps | MultipleSelectProps;

/**
 * Empties a single Select from inside it (controlled or not). The button then goes, so the focus
 * moves to the Select's own button and is not dropped on the page.
 */
function ClearButton({ trigger }: { trigger: RefObject<HTMLButtonElement | null> }) {
  const state = useContext(SelectStateContext);
  if (state?.value === null || state?.value === undefined) return null;
  return (
    // Not one more trigger of the Select: react-aria gives every button inside it the trigger's props.
    <ButtonContext.Provider value={null}>
      <IconButton
        size="sm"
        label="Clear the choice"
        icon={<CloseIcon size={16} />}
        onPress={() => {
          state.setValue(null);
          trigger.current?.focus();
        }}
        className="absolute inset-e-10 top-1/2 -translate-y-1/2"
      />
    </ButtonContext.Provider>
  );
}

/** The floating list of a Select; in react-aria's hidden tree (no state) just its options. */
function SelectList({ children }: { children: ReactNode }) {
  const state = useContext(SelectStateContext);
  return (
    <Floating state={state} placement="bottom start" className={LIST_BOX}>
      {children}
    </Floating>
  );
}

/**
 * A field that opens a short list (5 to 20 options; a longer one is a ComboBox): react-aria's
 * Select, so the arrows, typing a letter, Enter and Escape, screen readers and touch work, and the
 * list floats above the page. One choice by default; `selectionMode="multiple"` keeps the list
 * open and gives each option a box.
 *
 * ```tsx
 * <Select label="Skin type" options={SKIN_TYPES} value={skin} onChange={setSkin} />
 * ```
 */
export function Select(props: SelectProps) {
  const {
    label,
    options,
    placeholder = 'Select an option',
    description,
    errorMessage,
    isInvalid,
    className,
    isClearable = false,
    ...rest
  } = props;
  // The value props go over `rest`, with react-aria's keys made strings.
  const selection =
    props.selectionMode === 'multiple'
      ? {
          selectionMode: 'multiple' as const,
          value: props.value,
          defaultValue: props.defaultValue,
          onChange: (keys: Key[]) => {
            props.onChange?.(keys.map(String));
          },
        }
      : {
          selectionMode: 'single' as const,
          value: props.value,
          defaultValue: props.defaultValue,
          onChange: (key: Key | null) => {
            props.onChange?.(key === null ? null : String(key));
          },
        };
  const clearable = isClearable && props.isDisabled !== true;
  const trigger = useRef<HTMLButtonElement>(null);
  const ariaProps = { ...rest, ...selection } as AriaSelectProps<Row, 'single' | 'multiple'>;
  return (
    <AriaSelect<Row, 'single' | 'multiple'>
      validationBehavior="aria"
      {...ariaProps}
      placeholder={placeholder}
      isInvalid={isInvalid ?? errorMessage !== undefined}
      className={root({ className: cn('group/field', className) })}
    >
      <FieldParts label={label} description={description} errorMessage={errorMessage}>
        <div className="relative">
          <AriaButton ref={trigger} className={triggerStyles()}>
            <SelectValue<PickerOption>
              className={cn(
                'min-w-0 flex-1 truncate data-placeholder:text-foreground-subtle',
                clearable && 'me-9',
              )}
            >
              {({ isPlaceholder, selectedText }) => (isPlaceholder ? placeholder : selectedText)}
            </SelectValue>
            <ChevronDownIcon size={20} className={CHEVRON} />
          </AriaButton>
          {clearable ? <ClearButton trigger={trigger} /> : null}
        </div>
      </FieldParts>
      <SelectList>
        <ListBox<Row> items={keyed(options)} className="outline-none">
          {(option) => <OptionRow option={option} />}
        </ListBox>
      </SelectList>
    </AriaSelect>
  );
}

export interface ComboBoxProps {
  /** Always shown above the field (DS-6.11). */
  label: string;
  /** The options; with `onSearch` they are the server's answer, shown as they are. */
  options: readonly PickerOption[];
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
  /** What the empty box says, such as "Search brands". */
  placeholder?: string;
  description?: ReactNode;
  /** The error. Given, the field is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  isInvalid?: boolean;
  isRequired?: boolean;
  isDisabled?: boolean;
  /** Sends the value with a native form (a hidden input). */
  name?: string;
  autoFocus?: boolean;
  id?: string;
  onBlur?: () => void;
  /**
   * Search on the server: called with each typed text (debounce it in the app). The list then shows
   * `options` as given, without filtering them here, and keeps the chosen option at its end when
   * the latest results do not have it (the box shows its name). A value given at first must be in
   * the first `options`.
   */
  onSearch?: (text: string) => void;
  /** A server search is running: a spinner in the box and "Searching" in an empty list. */
  isLoading?: boolean;
  /** What an empty list says. @default 'No matches' */
  emptyText?: string;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/** The floating list of a ComboBox; in react-aria's hidden tree (no state) just its options. */
function ComboBoxList({ children }: { children: ReactNode }) {
  const state = useContext(ComboBoxStateContext);
  // The box also closes itself, such as when the page scrolls under it. react-stately then keeps the
  // options on the leaving list only through `toggle`, as the button closes it: with `setOpen` the
  // list falls back to an older one, empty at first, and "No matches" shows as it fades.
  const floating =
    state === null
      ? null
      : {
          isOpen: state.isOpen,
          setOpen: (open: boolean) => {
            if (open !== state.isOpen) state.toggle();
          },
        };
  return (
    <Floating state={floating} placement="bottom start" className={LIST_BOX}>
      {children}
    </Floating>
  );
}

/**
 * A text box that suggests options as the person types (react-aria's ComboBox): a long list
 * (states, brands) or a server search. The arrows move through the suggestions, Enter chooses and
 * Escape closes; the button at the end shows every option. Only an option can be chosen: text that
 * matches none goes back to the chosen option when the box loses the focus.
 *
 * ```tsx
 * <ComboBox label="State" options={STATES} value={state} onChange={setState} />
 * ```
 */
export function ComboBox({
  label,
  options,
  value,
  defaultValue,
  onChange,
  placeholder,
  description,
  errorMessage,
  isInvalid,
  onSearch,
  isLoading = false,
  emptyText = 'No matches',
  className,
  ...props
}: ComboBoxProps) {
  // react-aria names the box from the list: a chosen option missing from the latest server results
  // would leave the box empty while the value is still sent.
  const [chosen, setChosen] = useState<PickerOption | null>(
    () => options.find((option) => option.value === (value ?? defaultValue)) ?? null,
  );
  const shown =
    onSearch === undefined ||
    chosen === null ||
    (value !== undefined && value !== chosen.value) ||
    options.some((option) => option.value === chosen.value)
      ? options
      : [...options, chosen];
  return (
    <AriaComboBox<Row>
      validationBehavior="aria"
      {...props}
      {...(value === undefined ? {} : { value })}
      {...(defaultValue === undefined ? {} : { defaultValue })}
      onChange={(key: Key | null) => {
        const next = key === null ? null : String(key);
        setChosen(shown.find((option) => option.value === next) ?? null);
        onChange?.(next);
      }}
      // react-aria filters `defaultItems` itself; `items` are shown as given (the server filtered them).
      {...(onSearch === undefined
        ? { defaultItems: keyed(options) }
        : { items: keyed(shown), onInputChange: onSearch })}
      allowsEmptyCollection
      isInvalid={isInvalid ?? errorMessage !== undefined}
      className={root({ className: cn('group/field', className) })}
    >
      <FieldParts label={label} description={description} errorMessage={errorMessage}>
        <Group className={box({ className: 'pe-1' })}>
          <span className={icon()}>
            <SearchIcon size={20} />
          </span>
          <Input
            {...(placeholder === undefined ? {} : { placeholder })}
            className={input({ className: '[&::-webkit-search-cancel-button]:hidden' })}
          />
          {isLoading ? <Spinner size="sm" className="shrink-0 text-foreground-muted" /> : null}
          <AriaButton
            className={`${TOUCH_TARGET} relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground-subtle outline-none transition-colors duration-base ease-standard data-hovered:bg-surface-muted data-hovered:text-foreground data-focus-visible:focus-ring data-disabled:cursor-not-allowed`}
          >
            <ChevronDownIcon size={20} className={CHEVRON} />
          </AriaButton>
        </Group>
      </FieldParts>
      <ComboBoxList>
        <ListBox<Row>
          className="outline-none"
          renderEmptyState={() => <EmptyList>{isLoading ? 'Searching' : emptyText}</EmptyList>}
        >
          {(option) => <OptionRow option={option} />}
        </ListBox>
      </ComboBoxList>
    </AriaComboBox>
  );
}

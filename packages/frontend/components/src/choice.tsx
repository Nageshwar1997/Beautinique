import { createContext, useContext, type ReactNode, type Ref, type SyntheticEvent } from 'react';
import {
  CheckboxButton,
  CheckboxField,
  RadioButton,
  RadioField,
  RadioGroup as AriaRadioGroup,
  Text,
  type CheckboxFieldProps,
  type RadioFieldProps,
  type RadioGroupProps as AriaRadioGroupProps,
} from 'react-aria-components';

import { ErrorLine, FieldParts, fieldStyles } from './field.tsx';
import { cn, tv } from './merge.ts';
import { BoxMark, RadioMark } from './picker.tsx';

const { root } = fieldStyles();

export interface CheckboxProps extends Omit<
  CheckboxFieldProps,
  'children' | 'className' | 'style'
> {
  /** The label, next to the box: pressing it ticks the box too. */
  children: ReactNode;
  /** A line under the label. */
  description?: ReactNode;
  /** The error. Given, the checkbox is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  className?: string;
  /** The outer element (label, hint, error). */
  ref?: Ref<HTMLDivElement>;
}

/**
 * A link or button in the label (the terms of use) is its own control: react-aria's label ticks the
 * box on a press and stops the click, so the link would tick it and never open. Its events stop
 * here, before the label hears them; the rest of the label still ticks the box.
 */
const keepToControl = (event: SyntheticEvent) => {
  const control = (event.target as Element).closest('a[href], button');
  if (control !== null && event.currentTarget.contains(control)) event.stopPropagation();
};

const KEEP_TO_CONTROL = {
  onClick: keepToControl,
  onPointerDown: keepToControl,
  onPointerUp: keepToControl,
  onMouseDown: keepToControl,
  onMouseUp: keepToControl,
  onTouchStart: keepToControl,
  onTouchEnd: keepToControl,
  onKeyDown: keepToControl,
  onKeyUp: keepToControl,
};

/**
 * A checkbox with its label (react-aria: keyboard, screen reader and touch), a 44 px target. The
 * box fills with the brand and the tick pops in; hover shows a soft ring. `isIndeterminate` for
 * "some of them".
 *
 * ```tsx
 * <Checkbox isSelected={terms} onChange={setTerms} errorMessage={errors.terms}>
 *   I accept the terms
 * </Checkbox>
 * ```
 */
export function Checkbox({
  children,
  description,
  errorMessage,
  className,
  isInvalid,
  ...props
}: CheckboxProps) {
  return (
    <CheckboxField
      validationBehavior="aria"
      {...props}
      isInvalid={isInvalid ?? errorMessage !== undefined}
      className={cn('flex flex-col', className)}
    >
      <CheckboxButton className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-base text-foreground outline-none data-disabled:cursor-not-allowed data-disabled:opacity-60">
        {({ isSelected, isIndeterminate, isHovered, isPressed, isFocusVisible, isInvalid }) => (
          <>
            <BoxMark
              checked={isSelected}
              mixed={isIndeterminate}
              hovered={isHovered}
              pressed={isPressed}
              focusVisible={isFocusVisible}
              invalid={isInvalid}
            />
            <span {...KEEP_TO_CONTROL}>{children}</span>
          </>
        )}
      </CheckboxButton>
      {description === undefined ? null : (
        <Text slot="description" className="-mt-1.5 ps-8 text-sm text-foreground-muted">
          {description}
        </Text>
      )}
      {errorMessage === undefined ? null : (
        <div className="ps-8">
          <ErrorLine>{errorMessage}</ErrorLine>
        </div>
      )}
    </CheckboxField>
  );
}

/** How the options of a group look: rows, or cards with a border (a delivery speed, a plan). */
export type RadioLook = 'list' | 'cards';

const LookContext = createContext<RadioLook>('list');

export interface RadioGroupProps extends Omit<
  AriaRadioGroupProps,
  'children' | 'className' | 'style'
> {
  /** The question, above the options. */
  label: string;
  description?: ReactNode;
  /** The error. Given, the group is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  /** @default 'list' */
  look?: RadioLook;
  /** The options: `<Radio>`s. */
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * One choice out of a few, all in sight (react-aria: one tab stop, the arrow keys move and choose).
 * For five or more options, a Select.
 *
 * ```tsx
 * <RadioGroup label="Delivery" look="cards" value={speed} onChange={setSpeed}>
 *   <Radio value="standard" description="3 to 5 days">Standard</Radio>
 *   <Radio value="express" description="Tomorrow">Express</Radio>
 * </RadioGroup>
 * ```
 */
export function RadioGroup({
  label,
  description,
  errorMessage,
  look = 'list',
  children,
  className,
  isInvalid,
  orientation = 'vertical',
  ...props
}: RadioGroupProps) {
  const across = orientation === 'horizontal';
  return (
    <AriaRadioGroup
      validationBehavior="aria"
      {...props}
      orientation={orientation}
      isInvalid={isInvalid ?? errorMessage !== undefined}
      className={root({ className })}
    >
      <FieldParts label={label} description={description} errorMessage={errorMessage}>
        <div
          className={cn(
            look === 'cards'
              ? cn('grid gap-3', across && 'sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]')
              : cn('flex', across ? 'flex-row flex-wrap gap-x-6' : 'flex-col'),
          )}
        >
          <LookContext.Provider value={look}>{children}</LookContext.Provider>
        </div>
      </FieldParts>
    </AriaRadioGroup>
  );
}

const radioStyles = tv({
  slots: {
    field: 'flex flex-col',
    button:
      'flex cursor-pointer gap-3 text-base text-foreground outline-none data-disabled:cursor-not-allowed data-disabled:opacity-60',
    hint: 'text-sm text-foreground-muted',
  },
  variants: {
    look: {
      list: { button: 'min-h-11 w-fit items-center py-1', hint: '-mt-1 ps-8' },
      cards: {
        // The label's layer covers the whole card, so a press anywhere on it chooses it, while the
        // hint stays out of the option's name.
        field: [
          'relative gap-0.5 rounded-lg border border-border bg-surface p-4 shadow-xs',
          'transition-[border-color,box-shadow,background-color,scale] duration-base ease-standard',
          'has-data-hovered:border-border-strong has-data-hovered:shadow-sm has-data-pressed:scale-99',
          'has-data-focus-visible:focus-ring has-data-invalid:border-error',
          'data-selected:border-brand data-selected:bg-brand-subtle/40 data-selected:shadow-md data-selected:ring-1 data-selected:shadow-brand/10 data-selected:ring-brand',
          // Not dimmed as a whole: its hint must stay readable (4.5:1); the label and mark dim.
          'data-disabled:border-border data-disabled:bg-surface-muted data-disabled:shadow-none',
        ],
        button: 'items-center font-medium after:absolute after:inset-0 after:rounded-lg',
        hint: 'ps-8',
      },
    },
  },
});

export interface RadioProps extends Omit<RadioFieldProps, 'children' | 'className' | 'style'> {
  /** The option's label. */
  children: ReactNode;
  /** A line under the label, such as "1 to 2 days". */
  description?: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/** One option of a RadioGroup, with its label and a line under it. */
export function Radio({ children, description, className, ...props }: RadioProps) {
  const look = useContext(LookContext);
  const card = look === 'cards';
  const { field, button, hint } = radioStyles({ look });
  return (
    <RadioField {...props} className={field({ className })}>
      <RadioButton className={button()}>
        {({ isSelected, isHovered, isPressed, isFocusVisible, isInvalid }) => (
          <>
            <RadioMark
              checked={isSelected}
              hovered={isHovered && !card}
              pressed={isPressed && !card}
              focusVisible={isFocusVisible && !card}
              invalid={isInvalid}
            />
            {children}
          </>
        )}
      </RadioButton>
      {description === undefined ? null : (
        <Text slot="description" className={hint()}>
          {description}
        </Text>
      )}
    </RadioField>
  );
}

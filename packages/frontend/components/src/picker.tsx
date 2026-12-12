// Pieces the choice controls and pickers share (not exported from the package): the tick box, the
// round mark, the button that opens a list, one option of a list and what an empty list says.
import { CheckIcon, MinusIcon } from '@beautinique/frontend-icons';
import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { ListBoxItem } from 'react-aria-components';

import { tv } from './merge.ts';
import { useMotionPreset } from './provider.tsx';

/** One choice of a Select or a ComboBox: `value` is what the form gets, `label` what people see. */
export interface PickerOption {
  value: string;
  label: string;
  /** A second line, such as "3 to 5 days". */
  description?: string;
  isDisabled?: boolean;
}

/** The state of a control, as react-aria's render props say it. */
export interface MarkState {
  hovered?: boolean;
  pressed?: boolean;
  focusVisible?: boolean;
  invalid?: boolean;
}

const boxMarkStyles = tv({
  base: [
    'relative inline-flex size-5 shrink-0 items-center justify-center rounded-sm border-2 border-border-strong bg-surface text-brand-foreground shadow-xs',
    'transition-[background-color,border-color,box-shadow,scale] duration-base ease-standard',
  ],
  variants: {
    on: { true: 'border-brand bg-brand shadow-sm shadow-brand/30 inset-shadow-highlight' },
    invalid: { true: '' },
    hovered: { true: 'ring-4 ring-brand/10' },
    pressed: { true: 'scale-90' },
    focusVisible: { true: 'focus-ring' },
    dim: { true: 'opacity-60' },
  },
  compoundVariants: [
    { invalid: true, on: false, class: 'border-error' },
    { invalid: true, hovered: true, class: 'ring-error/10' },
  ],
});

/**
 * The square of a multiple choice: empty, ticked, or a dash for "some of them". It fills with the
 * brand color and the mark pops in (`transform` and `opacity`, DS-4.11).
 */
export function BoxMark({
  checked,
  mixed = false,
  dim = false,
  ...state
}: MarkState & { checked: boolean; mixed?: boolean; dim?: boolean }) {
  const preset = useMotionPreset();
  const on = checked || mixed;
  return (
    <span aria-hidden="true" className={boxMarkStyles({ on, dim, ...state })}>
      {on ? (
        <m.span
          key={mixed ? 'mixed' : 'checked'}
          className="inline-flex [&_path]:stroke-[2.5]"
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={preset.pop}
        >
          {mixed ? <MinusIcon size={16} /> : <CheckIcon size={16} />}
        </m.span>
      ) : null}
    </span>
  );
}

const radioMarkStyles = tv({
  slots: {
    ring: [
      'relative inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-border-strong bg-surface shadow-xs',
      'transition-[border-color,box-shadow,scale] duration-base ease-standard',
    ],
    dot: 'size-2.5 scale-0 rounded-full bg-brand opacity-0 transition-[scale,opacity] duration-base ease-spring',
  },
  variants: {
    on: { true: { ring: 'border-brand shadow-sm shadow-brand/30', dot: 'scale-100 opacity-100' } },
    invalid: { true: '' },
    hovered: { true: { ring: 'ring-4 ring-brand/10' } },
    pressed: { true: { ring: 'scale-90' } },
    focusVisible: { true: { ring: 'focus-ring' } },
  },
  compoundVariants: [
    { invalid: true, on: false, class: { ring: 'border-error' } },
    { invalid: true, hovered: true, class: { ring: 'ring-error/10' } },
  ],
});

/** The round mark of one choice out of a few: the brand dot grows in when it is chosen. */
export function RadioMark({ checked, ...state }: MarkState & { checked: boolean }) {
  const { ring, dot } = radioMarkStyles({ on: checked, ...state });
  return (
    <span aria-hidden="true" className={ring()}>
      <span className={dot()} />
    </span>
  );
}

/**
 * The button that opens a list (Select, HierarchySelect): the box of a text field, and while the
 * list is open (`data-open` on the field, `group/field`) the brand edge and its soft ring; focus
 * from the keyboard draws the full focus ring (DS-8.3).
 */
export const triggerStyles = tv({
  base: [
    'flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-md border border-border-strong bg-surface px-3.5 text-start text-base text-foreground shadow-xs outline-none',
    'transition-[border-color,box-shadow,background-color] duration-base ease-standard',
    'data-hovered:border-foreground-muted',
    'data-focus-visible:border-brand data-focus-visible:ring-4 data-focus-visible:ring-brand/15 data-focus-visible:focus-ring',
    'group-data-open/field:border-brand group-data-open/field:ring-4 group-data-open/field:ring-brand/15',
    'group-data-invalid/field:border-error group-data-invalid/field:ring-error/15',
    'data-disabled:cursor-not-allowed data-disabled:bg-surface-muted data-disabled:opacity-60',
  ],
});

/** The chevron at the end of a trigger: it turns while the list is open. */
export const CHEVRON =
  'shrink-0 text-foreground-subtle transition-transform duration-base ease-standard group-data-open/field:rotate-180 group-data-open/field:text-brand';

/** A list in a floating box: as wide as its field at least, wider for long rows, never past the screen. */
export const LIST_BOX =
  'max-h-72 max-w-[max(var(--trigger-width),min(24rem,calc(100vw-1.5rem)))] p-1.5 [scrollbar-width:thin]';

/** One row of a list: 40 px (44 on a touch screen, DS-8.5), tinted with the brand while it has the focus. */
export const optionStyles = tv({
  base: [
    'group/option flex min-h-10 cursor-pointer pointer-coarse:min-h-11 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-foreground outline-none',
    'transition-colors duration-fast ease-standard',
    'data-focused:bg-brand-subtle data-focused:text-brand-subtle-foreground',
    'data-focus-visible:focus-ring data-selected:font-medium',
    'data-disabled:cursor-not-allowed data-disabled:opacity-50',
  ],
});

/** The tick of a chosen row: it pops in. */
export function RowTick() {
  const preset = useMotionPreset();
  return (
    <m.span
      className="inline-flex shrink-0 text-brand-text"
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={preset.pop}
    >
      <CheckIcon size={16} />
    </m.span>
  );
}

/** One option of a list (Select, ComboBox): a box for several choices, a tick for one. */
export function OptionRow({ option }: { option: PickerOption }) {
  return (
    <ListBoxItem
      id={option.value}
      textValue={option.label}
      isDisabled={option.isDisabled ?? false}
      className={optionStyles()}
    >
      {({ isSelected, selectionMode }) => (
        <>
          {selectionMode === 'multiple' ? <BoxMark checked={isSelected} /> : null}
          {/* Named by all it shows (WCAG 2.5.3): the second line is part of the name too. */}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate">{option.label}</span>
            {option.description === undefined ? null : (
              <span className="text-xs font-normal wrap-break-word text-foreground-muted group-data-focused/option:text-brand-subtle-foreground">
                <span className="sr-only">, </span>
                {option.description}
              </span>
            )}
          </span>
          {selectionMode !== 'multiple' && isSelected ? <RowTick /> : null}
        </>
      )}
    </ListBoxItem>
  );
}

/** What an empty list says. */
export function EmptyList({ children }: { children: ReactNode }) {
  return <p className="px-3 py-6 text-center text-sm text-foreground-muted">{children}</p>;
}

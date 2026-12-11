import { useState, type ReactNode, type Ref } from 'react';
import {
  Button as AriaButton,
  ColorArea,
  ColorField,
  ColorSlider,
  ColorSwatch,
  ColorSwatchPicker,
  ColorSwatchPickerItem,
  ColorThumb,
  Dialog as AriaDialog,
  DialogTrigger,
  Group,
  Input,
  Label,
  SliderTrack,
  parseColor,
  type Color,
} from 'react-aria-components';

import { TOUCH_TARGET } from './button.tsx';
import { FieldParts, fieldStyles } from './field.tsx';
import { cn } from './merge.ts';
import { Floating } from './popover.tsx';

const { root, box, input } = fieldStyles();

/** Where the picker starts while the field is empty: the brand rose. */
const START = '#D6336C';

/** A thumb on a colour: a light edge with a thin dark ring reads on any colour; it grows on focus. */
const THUMB =
  'size-6 rounded-full border-2 border-surface shadow-md ring-1 ring-foreground/40 transition-[scale] duration-fast ease-standard data-dragging:scale-110 data-focus-visible:scale-125 data-focus-visible:focus-ring';

/** A swatch's own thin inner edge, so a light colour still shows its shape. */
const SWATCH_EDGE = 'ring-1 ring-foreground/15 ring-inset';

const toHsb = (hex: string): Color => parseColor(hex).toFormat('hsb');

export interface ColorPickerProps {
  /** Always shown above the field (DS-6.11). */
  label: string;
  /** `#RRGGBB`; null is no colour yet. */
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
  /** Ready colours to pick with one press (a brand's shades), as `#RRGGBB`. */
  swatches?: readonly string[];
  description?: ReactNode;
  /** The error. Given, the field is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  isInvalid?: boolean;
  isRequired?: boolean;
  isDisabled?: boolean;
  /** Sends the value with a native form. */
  name?: string;
  autoFocus?: boolean;
  id?: string;
  onBlur?: () => void;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * A colour as `#RRGGBB`, without transparency (a product's shade): a hex box to type in, and a
 * swatch button that opens a picker with a saturation and brightness area, a hue slider and ready
 * swatches (react-aria: the arrow keys move the thumbs, a screen reader hears the colour's name).
 *
 * ```tsx
 * <ColorPicker label="Shade colour" value={hex} onChange={setHex} swatches={['#8B1E3F', '#C2185B']} />
 * ```
 */
export function ColorPicker({
  label,
  value,
  defaultValue,
  onChange,
  swatches,
  description,
  errorMessage,
  isInvalid,
  isDisabled = false,
  className,
  ...props
}: ColorPickerProps) {
  const [own, setOwn] = useState<string | null>(defaultValue ?? null);
  const current = value === undefined ? own : value;
  // The area and the slider work in HSB, kept here so a grey (no hue) does not lose its hue.
  const [picker, setPicker] = useState<Color>(() => toHsb(current ?? START));
  const [shown, setShown] = useState(current);
  if (current !== shown) {
    setShown(current);
    if (current !== null && current !== picker.toString('hex')) setPicker(toHsb(current));
  }

  const commit = (hex: string | null) => {
    if (value === undefined) setOwn(hex);
    onChange?.(hex);
  };
  // A drag moves the thumbs at once and gives the value when it ends (or each arrow key ends),
  // so a form does not check itself on every frame of the drag.
  const fromPicker = (color: Color) => {
    setPicker(color);
    commit(color.toString('hex'));
  };

  return (
    <ColorField
      validationBehavior="aria"
      {...props}
      value={current}
      onChange={(color) => {
        commit(color === null ? null : color.toString('hex'));
      }}
      isDisabled={isDisabled}
      isInvalid={isInvalid ?? errorMessage !== undefined}
      className={root({ className })}
    >
      <FieldParts label={label} description={description} errorMessage={errorMessage}>
        <Group className={box({ className: 'ps-1.5' })}>
          <DialogTrigger>
            <AriaButton
              aria-label="Open the colour picker"
              isDisabled={isDisabled}
              className={`${TOUCH_TARGET} relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md outline-none transition-[scale] duration-base ease-standard data-hovered:scale-105 data-pressed:scale-95 data-focus-visible:focus-ring data-disabled:cursor-not-allowed`}
            >
              <ColorSwatch
                {...(current === null ? {} : { color: current })}
                className={cn(
                  'size-8 rounded-sm shadow-xs',
                  SWATCH_EDGE,
                  current === null &&
                    'bg-[repeating-linear-gradient(45deg,var(--color-surface-muted)_0_4px,transparent_4px_8px)]',
                )}
              />
            </AriaButton>
            <Floating placement="bottom start" className="p-3">
              <AriaDialog
                aria-label="Colour picker"
                className="flex w-60 flex-col gap-4 outline-none"
              >
                <ColorArea
                  value={picker}
                  onChange={setPicker}
                  onChangeEnd={fromPicker}
                  xChannel="saturation"
                  yChannel="brightness"
                  className={cn('aspect-4/3 w-full rounded-md shadow-inner', SWATCH_EDGE)}
                >
                  <ColorThumb className={THUMB} />
                </ColorArea>
                <ColorSlider
                  value={picker}
                  onChange={setPicker}
                  onChangeEnd={fromPicker}
                  channel="hue"
                  className="flex flex-col gap-1.5"
                >
                  <Label className="text-xs font-medium text-foreground-muted">Hue</Label>
                  <SliderTrack className={cn('h-6 w-full rounded-full', SWATCH_EDGE)}>
                    <ColorThumb className={cn(THUMB, 'top-1/2')} />
                  </SliderTrack>
                </ColorSlider>
                {swatches === undefined || swatches.length === 0 ? null : (
                  <ColorSwatchPicker
                    aria-label="Ready colours"
                    {...(current === null ? {} : { value: current })}
                    onChange={(color) => {
                      fromPicker(color.toFormat('hsb'));
                    }}
                    className="flex flex-wrap gap-2"
                  >
                    {swatches.map((swatch) => (
                      <ColorSwatchPickerItem
                        key={swatch}
                        color={swatch}
                        className="relative size-8 cursor-pointer rounded-sm outline-none pointer-coarse:size-11 transition-[scale] duration-fast ease-standard data-hovered:scale-110 data-focus-visible:focus-ring data-selected:ring-2 data-selected:ring-foreground data-selected:ring-offset-2 data-selected:ring-offset-surface"
                      >
                        <ColorSwatch className={cn('size-full rounded-sm', SWATCH_EDGE)} />
                      </ColorSwatchPickerItem>
                    ))}
                  </ColorSwatchPicker>
                )}
              </AriaDialog>
            </Floating>
          </DialogTrigger>
          <Input placeholder="#RRGGBB" className={input({ className: 'font-mono uppercase' })} />
        </Group>
      </FieldParts>
    </ColorField>
  );
}

import { AnimatePresence, m, useIsPresent } from 'motion/react';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  Dialog as AriaDialog,
  Header,
  Heading,
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  MenuSection as AriaMenuSection,
  OverlayTriggerStateContext,
  Popover as AriaPopover,
  PopoverContext,
  Separator,
  Tooltip as AriaTooltip,
  TooltipTrigger as AriaTooltipTrigger,
  TooltipTriggerStateContext,
  composeRenderProps,
  useSlottedContext,
  type MenuItemProps as AriaMenuItemProps,
  type MenuProps as AriaMenuProps,
  type MenuSectionProps as AriaMenuSectionProps,
  type Placement,
  type TooltipTriggerComponentProps,
} from 'react-aria-components';

import { useFocusGivenBack } from './focus-back.ts';
import { cn, tv } from './merge.ts';
import { useMotionPreset } from './provider.tsx';

const MotionTooltip = m.create(AriaTooltip);

/**
 * The popover, told by `AnimatePresence` when it is fading out. react-aria then lets go of the
 * focus: without it, a click outside or Escape pulls the focus back in as the box fades, and the
 * first option of a menu or a list lights up as if it were chosen.
 */
function LeavingPopover(props: Omit<ComponentProps<typeof AriaPopover>, 'restoreFocus'>) {
  const present = useIsPresent();
  const restoreFocus = useFocusGivenBack();
  return <AriaPopover {...props} restoreFocus={restoreFocus} isExiting={!present} />;
}

/**
 * While a popover is open, the page behind it is inert (react-aria's own underlay too), so a press
 * there lands on `<body>` and the browser takes the focus out of the box. react-aria then pulls it
 * back inside, and a list with nothing chosen gives it to its first option, which lit up as if
 * chosen while the box closed. Such a press only closes the box, so it keeps the focus where it is.
 * The same for a press on anything behind that takes no focus (the blank part of a parent of the
 * trigger, which stays out of the inert part): the browser would move the focus to `<body>` too.
 */
const TAKES_FOCUS =
  'a[href], button, input, select, textarea, summary, label, [tabindex], [contenteditable=""], [contenteditable="true"]';

function useFocusKeptOnPressBehind(isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return undefined;
    const keep = (event: MouseEvent) => {
      const target = event.target;
      if (
        target === document.body ||
        target === document.documentElement ||
        (target instanceof Element &&
          target.closest('[data-placement]') === null &&
          (target.closest('[inert]') !== null || target.closest(TAKES_FOCUS) === null))
      ) {
        event.preventDefault();
      }
    };
    document.addEventListener('mousedown', keep, true);
    return () => {
      document.removeEventListener('mousedown', keep, true);
    };
  }, [isOpen]);
}

/**
 * Whether a box was closed by a key and so goes at once, with no way out. The page behind a modal box
 * takes no key until the box is gone: a Tab pressed as it faded was lost, and a letter typed next
 * changed the Select. By the mouse or a finger it fades (DS-4.11).
 *
 * It goes in a second step of the same event, not in the one that closes it: a dialog that a menu
 * item opens comes in that one, and there it takes over from the menu what gets the focus back.
 */
function useGoneByKey(isOpen: boolean): boolean {
  const isByKey = useRef(false);
  const [isGone, setIsGone] = useState(false);
  useEffect(() => {
    if (!isOpen) return undefined;
    // The last of these before it closes is what closes it.
    const inputs = ['keydown', 'pointerdown', 'wheel'];
    const onInput = (event: Event) => {
      isByKey.current = event.type === 'keydown';
    };
    for (const input of inputs) document.addEventListener(input, onInput, true);
    return () => {
      for (const input of inputs) document.removeEventListener(input, onInput, true);
    };
  }, [isOpen]);
  useLayoutEffect(() => {
    setIsGone(!isOpen && isByKey.current);
  }, [isOpen]);
  return isGone && !isOpen;
}

/** How far a popover moves as it comes in, away from its trigger. */
function rise(placement: Placement | null, distance: number) {
  const side = placement?.split(' ')[0];
  if (side === 'top') return { y: distance };
  if (side === 'left' || side === 'start') return { x: distance };
  if (side === 'right' || side === 'end') return { x: -distance };
  return { y: -distance };
}

export interface FloatingProps {
  placement: Placement;
  /**
   * The open state, when it is not the context's: a Select's or a ComboBox's. Null inside the
   * hidden tree where react-aria reads a list's options: the content is then given as it is.
   */
  state?: { isOpen: boolean; setOpen: (open: boolean) => void } | null;
  className?: string;
  children: ReactNode;
}

/**
 * The animated box under a trigger: the state is the trigger's (`DialogTrigger`, `MenuTrigger`, a
 * Select, a ComboBox or a date picker).
 */
export function Floating({ placement, className, children, ...props }: FloatingProps) {
  const fromContext = useContext(OverlayTriggerStateContext);
  const state = props.state === undefined ? fromContext : props.state;
  const preset = useMotionPreset();
  const from = rise(placement, Math.min(preset.rise, 4));
  const isOpen = state?.isOpen ?? false;
  // The list of a ComboBox is no modal box: its field keeps the focus, and it closes only as the
  // field loses it. So a press beside it has to take the focus.
  const isNonModal = useSlottedContext(PopoverContext)?.isNonModal ?? false;
  useFocusKeptOnPressBehind(isOpen && !isNonModal);
  const isGone = useGoneByKey(isOpen);
  if (state === null) return children;
  if (isGone) return null;
  return (
    <AnimatePresence>
      {isOpen ? (
        <LeavingPopover
          isOpen
          onOpenChange={(open) => {
            state.setOpen(open);
          }}
          placement={placement}
          offset={6}
          className="z-popover flex flex-col outline-none"
        >
          {/* The box inside moves and has the look, not react-aria's own element: on a touch screen
              react-aria hides that one until the keyboard is up, and then writes back the opacity
              it found, which was the first one of motion's way in. */}
          <m.div
            className={cn(
              'flex min-h-0 min-w-(--trigger-width) flex-col overflow-hidden rounded-lg border border-border bg-surface/95 shadow-xl backdrop-blur-md',
              className,
            )}
            initial={{ opacity: 0, scale: 0.98, ...from }}
            animate={{ opacity: 1, scale: 1, x: 0, y: 0, transition: preset.enter }}
            exit={{ opacity: 0, scale: 0.98, transition: preset.exit }}
          >
            {/* The box cuts its corners and this part scrolls, with a thin bar (DS-6.14). */}
            <div className="flex min-h-0 flex-1 flex-col overflow-auto">{children}</div>
          </m.div>
        </LeavingPopover>
      ) : null}
    </AnimatePresence>
  );
}

export interface PopoverProps {
  /** The popover's heading; screen readers read it as its name. */
  title: string;
  /** Keep the heading for screen readers only, when the trigger already says it. */
  hideTitle?: boolean;
  /** @default 'bottom start' */
  placement?: Placement;
  /** The content; a function gets `close`. */
  children: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
}

/**
 * A small panel by its trigger, inside a `DialogTrigger`: filters, a short form, details. The focus
 * goes in and comes back to the trigger; Escape or a click outside closes it.
 */
export function Popover({
  title,
  hideTitle = false,
  placement = 'bottom start',
  children,
  className,
}: PopoverProps) {
  return (
    <Floating
      placement={placement}
      className={cn('max-w-[min(24rem,calc(100vw-2rem))] p-4', className)}
    >
      <AriaDialog className="outline-none">
        {({ close }) => (
          <>
            <Heading
              slot="title"
              className={hideTitle ? 'sr-only' : 'mb-2 text-base font-semibold text-foreground'}
            >
              {title}
            </Heading>
            {typeof children === 'function' ? children(close) : children}
          </>
        )}
      </AriaDialog>
    </Floating>
  );
}

export interface MenuProps<T> extends Omit<AriaMenuProps<T>, 'className'> {
  /** @default 'bottom end', and beside its item (`end top`) for the menu of a `SubmenuTrigger` */
  placement?: Placement;
  className?: string;
}

/** The list of a `MenuTrigger`: arrow keys move, typing a letter jumps, Enter chooses. */
export function Menu<T extends object>({ placement, className, ...props }: MenuProps<T>) {
  // A submenu opens beside its item, as react-aria's SubmenuTrigger places it.
  const popover = useSlottedContext(PopoverContext);
  const fromSubmenu = popover?.trigger === 'SubmenuTrigger' ? popover.placement : undefined;
  return (
    <Floating
      placement={placement ?? fromSubmenu ?? 'bottom end'}
      className="max-w-[calc(100vw-2rem)] min-w-48"
    >
      <AriaMenu {...props} className={cn('p-1.5 outline-none', className)} />
    </Floating>
  );
}

const menuItemStyles = tv({
  base: [
    // 40 px, and 44 on a touch screen (DS-8.5).
    'group/item flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-base outline-none select-none pointer-coarse:min-h-11',
    'transition-[background-color,color] duration-fast ease-standard data-focus-visible:focus-ring',
    'data-disabled:cursor-not-allowed data-disabled:opacity-50',
  ],
  variants: {
    tone: {
      default:
        'text-foreground data-focused:bg-brand-subtle data-focused:text-brand-subtle-foreground',
      destructive:
        'text-error data-focused:bg-error-subtle data-focused:text-error-subtle-foreground',
    },
  },
  defaultVariants: { tone: 'default' },
});

export interface MenuItemProps<T> extends AriaMenuItemProps<T> {
  /** An icon before the words, from `@beautinique/frontend-icons`. */
  icon?: ReactNode;
  /** `destructive` for an action such as "Delete". @default 'default' */
  tone?: 'default' | 'destructive';
}

/** One choice of a menu; with `href` it is a link (the router of `UiProvider` moves to it). */
export function MenuItem<T extends object>({
  icon,
  tone,
  className,
  children,
  ...props
}: MenuItemProps<T>) {
  const textValue = props.textValue ?? (typeof children === 'string' ? children : undefined);
  return (
    <AriaMenuItem
      {...props}
      {...(textValue === undefined ? {} : { textValue })}
      className={composeRenderProps(className, (outside) =>
        menuItemStyles({ tone, className: outside }),
      )}
    >
      {composeRenderProps(children, (content) => (
        <>
          {icon === undefined ? null : (
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex shrink-0 transition-colors duration-fast ease-standard',
                tone === 'destructive'
                  ? 'text-error'
                  : 'text-foreground-muted group-data-focused/item:text-brand-text',
              )}
            >
              {icon}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate">{content}</span>
        </>
      ))}
    </AriaMenuItem>
  );
}

export interface MenuSectionProps<T> extends Omit<AriaMenuSectionProps<T>, 'children'> {
  /** The group's name, shown above it. */
  title?: string;
  /** The section's items (for a list from data, react-aria's `Collection`). */
  children: ReactNode;
}

/** A named group of menu items. */
export function MenuSection<T extends object>({ title, children, ...props }: MenuSectionProps<T>) {
  return (
    <AriaMenuSection {...props}>
      {title === undefined ? null : (
        <Header className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-foreground-muted uppercase">
          {title}
        </Header>
      )}
      {children}
    </AriaMenuSection>
  );
}

/** A line between groups of a menu. */
export function MenuSeparator() {
  return <Separator className="-mx-1.5 my-1.5 h-px border-0 bg-border" />;
}

export interface TooltipProps {
  children: ReactNode;
  /** @default 'top' */
  placement?: Placement;
  className?: string;
}

/**
 * A short hint for the control inside the same `TooltipTrigger`, on hover and on keyboard focus;
 * Escape hides it (WCAG 1.4.13). It adds to a label and never stands in for one.
 */
export function Tooltip({ children, placement = 'top', className }: TooltipProps) {
  const state = useContext(TooltipTriggerStateContext);
  const preset = useMotionPreset();
  return (
    <AnimatePresence>
      {state?.isOpen ? (
        <MotionTooltip
          isOpen
          placement={placement}
          offset={6}
          className={cn(
            'z-tooltip max-w-64 rounded-md bg-surface-inverse px-2.5 py-1.5 text-sm font-medium text-foreground-inverse shadow-lg',
            className,
          )}
          initial={{ opacity: 0, scale: 0.94, ...rise(placement, 4) }}
          animate={{ opacity: 1, scale: 1, x: 0, y: 0, transition: preset.enter }}
          exit={{ opacity: 0, transition: preset.exit }}
        >
          {children}
        </MotionTooltip>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Wraps a control and its `Tooltip`. It opens after a short rest of the pointer, at once on keyboard
 * focus, and stays while the pointer moves onto it.
 */
export function TooltipTrigger(props: TooltipTriggerComponentProps) {
  return <AriaTooltipTrigger delay={600} closeDelay={300} {...props} />;
}

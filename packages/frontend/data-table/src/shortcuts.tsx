import { Dialog } from '@beautinique/frontend-components';
import { useEffect, useEffectEvent, useState, type RefObject } from 'react';

// The keys of a staff list (DS-5.6): `/` goes to the list's search, `?` shows the list of keys.
// A key that is a single character never fires while the person types in a field.

/** One key and what it does, as the list of shortcuts shows it. */
export interface Shortcut {
  keys: string;
  label: string;
}

/** The keys every staff list has. */
export const LIST_SHORTCUTS: readonly Shortcut[] = Object.freeze([
  { keys: '/', label: 'Go to the search of the list' },
  { keys: '?', label: 'Show this list of keys' },
  { keys: 'Esc', label: 'Close a dialog or a side sheet' },
]);

/** True while the focus is in something the person types into. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.closest('input, textarea, select, [role="textbox"], [role="spinbutton"]') !== null;
}

export interface ListShortcutsOptions {
  /** The list's search field (or its first filter): `/` moves the focus to it. */
  searchRef?: RefObject<HTMLElement | null>;
  /** `?`: show the list of keys. */
  onHelp: () => void;
}

/** Listens for `/` and `?` on the page while the list is shown. */
export function useListShortcuts({ searchRef, onHelp }: ListShortcutsOptions): void {
  // The latest search and help, without listening again at every render.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTyping(event.target)) return;
    if (event.key === '/') {
      const search = searchRef?.current;
      if (search === null || search === undefined) return;
      event.preventDefault();
      search.focus();
    } else if (event.key === '?') {
      event.preventDefault();
      onHelp();
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      onKey(event);
    };
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
    };
  }, []);
}

export interface ShortcutsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** @default LIST_SHORTCUTS */
  shortcuts?: readonly Shortcut[];
}

/** The list of keys, in a small dialog. */
export function ShortcutsDialog({
  isOpen,
  onOpenChange,
  shortcuts = LIST_SHORTCUTS,
}: ShortcutsDialogProps) {
  return (
    <Dialog title="Keyboard shortcuts" size="sm" isOpen={isOpen} onOpenChange={onOpenChange}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3">
        {shortcuts.map((shortcut) => (
          <div key={shortcut.keys} className="contents">
            <dt>
              <kbd className="inline-flex min-w-8 justify-center rounded-md border border-border-strong bg-surface-muted px-2 py-0.5 font-mono text-sm shadow-xs">
                {shortcut.keys}
              </kbd>
            </dt>
            <dd className="text-sm">{shortcut.label}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

export interface ListShortcutsProps {
  searchRef?: RefObject<HTMLElement | null>;
  shortcuts?: readonly Shortcut[];
}

/** The keys of a list and their dialog, in one: put it once on the list's page. */
export function ListShortcuts({ searchRef, shortcuts }: ListShortcutsProps) {
  const [open, setOpen] = useState(false);
  useListShortcuts({
    ...(searchRef === undefined ? {} : { searchRef }),
    onHelp: () => {
      setOpen(true);
    },
  });
  return (
    <ShortcutsDialog
      isOpen={open}
      onOpenChange={setOpen}
      {...(shortcuts === undefined ? {} : { shortcuts })}
    />
  );
}

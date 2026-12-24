import {
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  ErrorIcon,
  SearchIcon,
} from '@beautinique/frontend-icons';
import { m } from 'motion/react';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Button as AriaButton,
  Collection,
  Dialog as AriaDialog,
  DialogTrigger,
  Group,
  Input,
  SearchField,
  Tree,
  TreeItem,
  TreeItemContent,
  type Key,
  type Selection,
} from 'react-aria-components';

import { Button, TOUCH_TARGET } from './button.tsx';
import { fieldStyles } from './field.tsx';
import {
  branchValues,
  chosenBelow,
  descendantsOf,
  filterTree,
  indexTree,
  isBranch,
  withoutCovered,
  type HierarchyOption,
} from './hierarchy-tree.ts';
import { cn } from './merge.ts';
import { BoxMark, CHEVRON, EmptyList, RowTick, optionStyles, triggerStyles } from './picker.tsx';
import { Floating } from './popover.tsx';
import { useMotionPreset } from './provider.tsx';

export type { HierarchyOption } from './hierarchy-tree.ts';

const {
  root,
  head,
  body,
  label: labelStyle,
  box,
  input,
  icon,
  description: descriptionStyle,
  error,
} = fieldStyles();

interface HierarchySelectBaseProps {
  /** Always shown above the field (DS-6.11). */
  label: string;
  options: readonly HierarchyOption[];
  /**
   * What can be chosen: `leaf` only options without children (a product's category), `any` a
   * branch too (a filter: "Lips" is every lip product). @default 'leaf'
   */
  selectable?: 'leaf' | 'any';
  /** What the field says while nothing is chosen. @default 'Select an option' */
  placeholder?: string;
  /** What the search box says. @default 'Search' */
  searchPlaceholder?: string;
  description?: ReactNode;
  /** The error. Given, the field is invalid and the message shows under it. */
  errorMessage?: ReactNode;
  isInvalid?: boolean;
  isDisabled?: boolean;
  /** Sends the value with a native form (hidden inputs, one per chosen option). */
  name?: string;
  id?: string;
  /** Called when the box closes: the form's "touched". */
  onBlur?: () => void;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export interface SingleHierarchySelectProps extends HierarchySelectBaseProps {
  selectionMode?: 'single';
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
}

export interface MultipleHierarchySelectProps extends HierarchySelectBaseProps {
  /**
   * Several choices, each with a box; the box stays open until "Done". With `selectable="any"` a
   * chosen branch covers everything under it (those show ticked and cannot be chosen apart).
   */
  selectionMode: 'multiple';
  value?: readonly string[];
  defaultValue?: readonly string[];
  onChange?: (value: string[]) => void;
}

export type HierarchySelectProps = SingleHierarchySelectProps | MultipleHierarchySelectProps;

/**
 * A field that opens a tree of options (categories, State and district) with a search above it
 * (react-aria's Tree: the arrows move, Right and Left open and close a branch, Enter chooses and
 * Escape closes and gives the focus back). A search shows the options that match, everything under
 * them and the branches that lead to them. One choice by default (the box closes on it);
 * `selectionMode="multiple"` gives each option a box.
 *
 * ```tsx
 * <HierarchySelect label="Category" options={CATEGORIES} value={category} onChange={setCategory} />
 * ```
 */
export function HierarchySelect(props: HierarchySelectProps) {
  const {
    label,
    options,
    selectable = 'leaf',
    placeholder = 'Select an option',
    searchPlaceholder = 'Search',
    description,
    errorMessage,
    isInvalid,
    isDisabled = false,
    name,
    className,
    ref,
  } = props;
  const preset = useMotionPreset();
  const multiple = props.selectionMode === 'multiple';
  const own = useId();
  const baseId = props.id ?? own;
  const labelId = `${baseId}-label`;
  const valueId = `${baseId}-value`;
  const descriptionId = `${baseId}-description`;
  const errorId = `${baseId}-error`;
  const invalid = isInvalid ?? errorMessage !== undefined;

  const index = useMemo(() => indexTree(options), [options]);

  // The value as a list, controlled or not.
  const [ownValue, setOwnValue] = useState<readonly string[]>(() => {
    if (props.selectionMode === 'multiple') return [...(props.defaultValue ?? [])];
    return props.defaultValue === undefined || props.defaultValue === null
      ? []
      : [props.defaultValue];
  });
  const given = props.value;
  // One array per value (not per render), so what is worked out from it is kept.
  const chosen = useMemo<readonly string[]>(() => {
    if (given === undefined) return ownValue;
    if (given === null) return [];
    return typeof given === 'string' ? [given] : given;
  }, [given, ownValue]);
  const commit = (next: readonly string[]) => {
    if (given === undefined) setOwnValue(next);
    if (props.selectionMode === 'multiple') props.onChange?.([...next]);
    else props.onChange?.(next[0] ?? null);
  };

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<ReadonlySet<Key>>(new Set());
  const treeRef = useRef<HTMLDivElement>(null);

  const { tree, matches } = useMemo(() => filterTree(options, query), [options, query]);
  const searching = query.trim() !== '';

  const canChoose = (option: HierarchyOption) =>
    option.isDisabled !== true && (selectable === 'any' || !isBranch(option));

  // With `any`, a chosen branch covers what is under it.
  const covered = useMemo(() => {
    const found = new Set<string>();
    if (!multiple || selectable !== 'any') return found;
    for (const value of chosen) {
      const entry = index.get(value);
      if (entry !== undefined) for (const below of descendantsOf(entry.option)) found.add(below);
    }
    return found;
  }, [chosen, index, multiple, selectable]);

  const disabledKeys = useMemo(() => {
    const keys = new Set<string>(covered);
    for (const [value, { option }] of index) {
      if (option.isDisabled === true || (selectable === 'leaf' && isBranch(option)))
        keys.add(value);
    }
    return keys;
  }, [index, covered, selectable]);

  const counts = useMemo(() => chosenBelow(chosen, index), [chosen, index]);
  const chosenSet = useMemo(() => new Set(chosen), [chosen]);

  const openChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      // Open the branches that lead to the chosen options.
      const above = new Set<Key>(expanded);
      for (const value of chosen) {
        for (const ancestor of index.get(value)?.ancestors ?? []) above.add(ancestor);
      }
      setExpanded(above);
    } else {
      setQuery('');
      props.onBlur?.();
    }
  };

  const chooseOne = (value: string) => {
    commit([value]);
    openChange(false);
  };

  // From the latest state: react-aria keeps rendered rows, so a row's press may hold an old render.
  const toggleExpanded = (value: string) => {
    setExpanded((before) => {
      const next = new Set(before);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const onSelectionChange = (keys: Selection) => {
    // Ctrl+A: "all" takes what cannot be chosen and what a search hides too.
    if (keys === 'all') return;
    const picked = [...keys].map(String);
    if (!multiple) {
      const [first] = picked;
      // Pressing the chosen option again keeps it and closes.
      if (first === undefined) openChange(false);
      else chooseOne(first);
      return;
    }
    commit(withoutCovered(picked, index));
  };

  /**
   * Enter chooses (or with several, ticks and unticks) the focused option, as Space does:
   * react-aria's toggle selection leaves Enter to actions, and a row cannot have both here.
   */
  const onTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter') return;
    const key = (event.target as HTMLElement).closest('[role="row"]')?.getAttribute('data-key');
    const option = key === null || key === undefined ? undefined : index.get(key)?.option;
    if (option === undefined || !canChoose(option) || covered.has(option.value)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!multiple) chooseOne(option.value);
    else if (chosenSet.has(option.value)) commit(chosen.filter((value) => value !== option.value));
    else commit(withoutCovered([...chosen, option.value], index));
  };

  const summary = multiple
    ? chosen.map((value) => index.get(value)?.option.label ?? value).join(', ')
    : chosen[0] === undefined
      ? ''
      : (index.get(chosen[0])?.path.join(' › ') ?? chosen[0]);

  const renderOption = (option: HierarchyOption): ReactNode => {
    const branch = isBranch(option);
    const choosable = canChoose(option);
    const isCovered = covered.has(option.value);
    const below = counts.get(option.value) ?? 0;
    return (
      <TreeItem
        key={option.value}
        id={option.value}
        // The row's name: one under a chosen branch says it is in the choice too.
        textValue={isCovered ? `${option.label}, included` : option.label}
        className={optionStyles({
          className: cn('ps-1', option.isDisabled === true && 'cursor-not-allowed opacity-50'),
        })}
        // A branch that cannot be chosen opens and closes on a press (and Enter) instead.
        {...(branch && !choosable
          ? {
              onAction: () => {
                toggleExpanded(option.value);
              },
            }
          : {})}
      >
        <TreeItemContent>
          {({ hasChildItems, isExpanded, isSelected, level }) => (
            <div
              className="flex min-w-0 flex-1 items-center gap-2"
              style={{ paddingInlineStart: `${String((level - 1) * 1.25)}rem` }}
            >
              {hasChildItems ? (
                <AriaButton
                  slot="chevron"
                  className={`${TOUCH_TARGET} relative inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-foreground-subtle outline-none transition-colors duration-fast ease-standard data-hovered:bg-surface-muted data-hovered:text-foreground`}
                >
                  <ChevronRightIcon
                    size={16}
                    className={cn(
                      'transition-transform duration-base ease-standard',
                      isExpanded && 'rotate-90',
                    )}
                  />
                </AriaButton>
              ) : (
                <span aria-hidden="true" className="size-7 shrink-0" />
              )}
              {multiple && (choosable || isCovered) ? (
                <BoxMark checked={isSelected || isCovered} dim={isCovered} />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {below > 0 && !isSelected ? (
                <span className="shrink-0 rounded-full bg-brand-subtle px-2 py-0.5 text-xs font-medium text-brand-subtle-foreground">
                  {below} chosen
                </span>
              ) : null}
              {!multiple && isSelected ? <RowTick /> : null}
            </div>
          )}
        </TreeItemContent>
        {branch ? (
          <Collection items={option.children ?? []} dependencies={[covered, chosen]}>
            {(child) => renderOption(child)}
          </Collection>
        ) : null}
      </TreeItem>
    );
  };

  const describedBy =
    [description !== undefined && descriptionId, invalid && errorMessage !== undefined && errorId]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div
      ref={ref}
      data-open={open || undefined}
      data-invalid={invalid || undefined}
      className={root({ className: cn('group/field', className) })}
    >
      <div className={head()}>
        <span id={labelId} className={labelStyle()}>
          {label}
        </span>
        {description === undefined ? null : (
          <p id={descriptionId} className={descriptionStyle()}>
            {description}
          </p>
        )}
      </div>
      <div className={body()}>
        <DialogTrigger isOpen={open} onOpenChange={openChange}>
          <AriaButton
            id={baseId}
            isDisabled={isDisabled}
            aria-labelledby={`${labelId} ${valueId}`}
            {...(describedBy === undefined ? {} : { 'aria-describedby': describedBy })}
            className={triggerStyles()}
          >
            <span
              id={valueId}
              className={cn('min-w-0 flex-1 truncate', summary === '' && 'text-foreground-subtle')}
            >
              {summary === '' ? placeholder : summary}
            </span>
            <ChevronDownIcon size={20} className={CHEVRON} />
          </AriaButton>
          <Floating
            placement="bottom start"
            className="flex max-h-104 w-(--trigger-width) min-w-72 flex-col overflow-hidden p-2"
          >
            <AriaDialog
              aria-labelledby={labelId}
              className="flex min-h-0 flex-1 flex-col gap-2 outline-none"
            >
              <SearchField
                value={query}
                onChange={setQuery}
                aria-label="Search the options"
                autoFocus
                className="group/search"
              >
                <Group className={box({ className: 'h-10 pe-1 shadow-none' })}>
                  <span className={icon()}>
                    <SearchIcon size={16} />
                  </span>
                  <Input
                    placeholder={searchPlaceholder}
                    onKeyDown={(event) => {
                      // From the search down into the tree, as in a list.
                      if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        treeRef.current?.querySelector<HTMLElement>('[role="row"]')?.focus();
                      }
                    }}
                    className={input({
                      // 16 px, as every input: a smaller one makes a phone zoom in on focus (DS-4.2).
                      className: '[&::-webkit-search-cancel-button]:hidden',
                    })}
                  />
                  <AriaButton
                    className={`${TOUCH_TARGET} relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-foreground-subtle outline-none data-hovered:bg-surface-muted data-hovered:text-foreground data-focus-visible:focus-ring group-data-empty/search:hidden`}
                  >
                    <CloseIcon size={16} />
                  </AriaButton>
                </Group>
              </SearchField>
              <div aria-live="polite" className="sr-only">
                {searching
                  ? `${String(matches)} ${matches === 1 ? 'option' : 'options'} found`
                  : ''}
              </div>
              {/* Enter, caught before the rows: see onTreeKeyDown. */}
              <div className="flex min-h-0 flex-1 flex-col" onKeyDownCapture={onTreeKeyDown}>
                <Tree
                  ref={treeRef}
                  aria-labelledby={labelId}
                  items={tree}
                  // react-aria keeps rendered rows; these redraw them when what they show changes.
                  dependencies={[covered, chosen]}
                  selectionMode={multiple ? 'multiple' : 'single'}
                  selectionBehavior="toggle"
                  // Escape closes the box and keeps the choice; react-aria's default would clear the
                  // selection first and keep the box open.
                  escapeKeyBehavior="none"
                  selectedKeys={chosenSet}
                  onSelectionChange={onSelectionChange}
                  disabledKeys={disabledKeys}
                  disabledBehavior="selection"
                  expandedKeys={searching ? new Set(branchValues(tree)) : expanded}
                  onExpandedChange={(keys) => {
                    if (!searching) setExpanded(keys);
                  }}
                  renderEmptyState={() => (
                    <EmptyList>{searching ? 'No matching options' : 'No options'}</EmptyList>
                  )}
                  className="min-h-0 flex-1 overflow-auto outline-none"
                >
                  {(option) => renderOption(option)}
                </Tree>
              </div>
              {multiple ? (
                <footer className="flex items-center justify-between gap-2 border-t border-border pt-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    isDisabled={chosen.length === 0}
                    onPress={() => {
                      commit([]);
                    }}
                  >
                    Clear all
                  </Button>
                  <Button
                    size="sm"
                    onPress={() => {
                      openChange(false);
                    }}
                  >
                    Done
                  </Button>
                </footer>
              ) : null}
            </AriaDialog>
          </Floating>
        </DialogTrigger>
        {invalid && errorMessage !== undefined ? (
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
        {name === undefined
          ? null
          : chosen.map((value) => <input key={value} type="hidden" name={name} value={value} />)}
      </div>
    </div>
  );
}

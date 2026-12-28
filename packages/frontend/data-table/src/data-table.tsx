import { Button, Skeleton, cn, useMotionPreset } from '@beautinique/frontend-components';
import { m } from 'motion/react';
import { Fragment, useEffect, useMemo, useRef, type Key, type ReactNode } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';

// The list of a staff app (DS-5.6, DS-6.2): a table with a sticky header from `md` up, cards on a
// phone, and the next page with "Load more" (cursor pages). A row opens its detail, in a side sheet
// the app draws. The filters live in the address (`useUrlFilters`).

/** One column of a `DataTable`. */
export interface DataColumn<T> {
  id: string;
  /** The column's heading; on a card, the name of the fact. */
  header: string;
  /** What a row shows in this column. */
  cell: (row: T) => ReactNode;
  /**
   * The column that names a row (one per table): a screen reader reads it first, and a card on a
   * phone has it as its title.
   */
  isRowHeader?: boolean;
  /** Left off the card on a phone, for a fact that only a wide screen has room for. */
  hideOnCard?: boolean;
  /** Classes of the column's heading and cells, such as `w-40` or `text-end`. */
  className?: string;
}

export interface DataTableProps<T> {
  /** What the table lists, such as "Audit entries": the table's and the cards' accessible name. */
  label: string;
  columns: readonly DataColumn<T>[];
  rows: readonly T[];
  /** A row's own id, unique in the list. */
  rowKey: (row: T) => string;
  /** Opens a row's detail; without it the rows are plain text. */
  onRowAction?: (row: T) => void;
  /** A row in a few words, for typing to a row and the card's button. @default the row's key */
  rowLabel?: (row: T) => string;
  /** The first page is on its way: shapes of rows instead. */
  isLoading?: boolean;
  /** Said to a screen reader while the first page loads. @default `Loading the ${label}` */
  loadingLabel?: string;
  /** The first page failed: this (the app's own Alert with "Try again") in place of the rows. */
  error?: ReactNode;
  /** What an empty list says. */
  empty: ReactNode;
  /**
   * What a list says with no row yet and a page after the last one: a search in parts may find
   * nothing in the first of them. @default 'Nothing in the part searched so far.'
   */
  emptySoFar?: ReactNode;
  /** There is a page after the last one shown. */
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  /** @default 'Load more' */
  loadMoreLabel?: string;
  className?: string;
}

/** How many shapes of rows stand in for the first page. */
const LOADING_ROWS = 5;
/** Rows of one page come in one after the other; a longer page starts the count again. */
const STAGGER_ROWS = 50;

/**
 * "Load more" goes with the last page, and the focus with it (DS-8.4): it then goes to the first row
 * that came, in the table or, on a phone, in the cards, or to what an empty list says.
 */
function useFocusOnNewRows(hasMore: boolean, count: number) {
  const list = useRef<HTMLDivElement>(null);
  const emptyText = useRef<HTMLDivElement>(null);
  /** How many rows there were at the press, until its page is there. */
  const pressedAt = useRef<number | null>(null);
  useEffect(() => {
    const from = pressedAt.current;
    if (from === null || (hasMore && count === from)) return;
    pressedAt.current = null;
    if (hasMore) return;
    // react-aria puts the table's new rows on the page one render later.
    requestAnimationFrame(() => {
      // Somewhere else by now: the person took it there.
      if (document.activeElement !== document.body) return;
      if (count === 0) {
        emptyText.current?.focus();
        return;
      }
      const index = Math.min(from, count - 1);
      const card = list.current?.querySelector<HTMLElement>(
        `:scope > ul > li:nth-child(${String(index + 1)})`,
      );
      // Of the two only the one in sight takes the focus.
      list.current?.querySelector('tbody')?.rows[index]?.focus();
      (card?.querySelector<HTMLElement>(':scope > button') ?? card)?.focus();
    });
  }, [hasMore, count]);
  return {
    list,
    emptyText,
    onPress: () => {
      pressedAt.current = count;
    },
  };
}

/** A list of rows: a table from `md` up, cards below it, and "Load more" under both. */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  onRowAction,
  rowLabel,
  isLoading = false,
  loadingLabel,
  error,
  empty,
  emptySoFar = 'Nothing in the part searched so far.',
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  loadMoreLabel = 'Load more',
  className,
}: DataTableProps<T>) {
  const newRows = useFocusOnNewRows(hasMore, rows.length);
  if (isLoading) {
    return (
      <div aria-busy="true" className={cn('flex flex-col gap-3', className)}>
        <p role="status" className="sr-only">
          {loadingLabel ?? `Loading the ${label.toLowerCase()}`}
        </p>
        {Array.from({ length: LOADING_ROWS }, (_, index) => (
          <Skeleton key={index} shape="block" className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (error !== undefined && error !== null) return <div className={className}>{error}</div>;
  const goesOn = hasMore && onLoadMore !== undefined;
  const labelOf = rowLabel ?? rowKey;
  return (
    <div ref={newRows.list} className={cn('flex flex-col gap-4', className)}>
      {rows.length === 0 ? (
        <div
          ref={newRows.emptyText}
          // It takes the focus of "Load more" when the last page brings nothing either.
          tabIndex={-1}
          className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted outline-none focus-visible:focus-ring"
        >
          {goesOn ? emptySoFar : empty}
        </div>
      ) : (
        <>
          <TableView
            label={label}
            columns={columns}
            rows={rows}
            rowKey={rowKey}
            rowLabel={labelOf}
            {...(onRowAction === undefined ? {} : { onRowAction })}
          />
          <CardList
            label={label}
            columns={columns}
            rows={rows}
            rowKey={rowKey}
            rowLabel={labelOf}
            {...(onRowAction === undefined ? {} : { onRowAction })}
          />
        </>
      )}
      {goesOn ? (
        <Button
          variant="secondary"
          className="self-center"
          isPending={isLoadingMore}
          onPress={() => {
            newRows.onPress();
            onLoadMore();
          }}
        >
          {loadMoreLabel}
        </Button>
      ) : null}
    </div>
  );
}

interface ViewProps<T> {
  label: string;
  columns: readonly DataColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowLabel: (row: T) => string;
  onRowAction?: (row: T) => void;
}

/** From `md` up: react-aria's table (arrow keys between rows, Enter opens), its header sticky. */
function TableView<T>({ label, columns, rows, rowKey, rowLabel, onRowAction }: ViewProps<T>) {
  const preset = useMotionPreset();
  // Each row by its key, once per list, for the row a key press or a click names.
  const byKey = useMemo(() => new Map(rows.map((row) => [rowKey(row), row])), [rows, rowKey]);
  const open =
    onRowAction === undefined
      ? undefined
      : (key: Key) => {
          const row = byKey.get(String(key));
          if (row !== undefined) onRowAction(row);
        };
  return (
    <m.div
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: preset.enter }}
      className="hidden overflow-hidden rounded-xl border border-border bg-surface shadow-sm md:block"
    >
      {/* The box clips its corners and the inside scrolls, with the thin scrollbar (DS-6.14). A row
          that the arrow keys go up to stops below the sticky header, as tall as the padding (DS-8.3). */}
      <div className="max-h-[70dvh] scroll-pt-11 overflow-auto">
        <Table
          aria-label={label}
          {...(open === undefined ? {} : { onRowAction: open })}
          className="w-full border-separate border-spacing-0 text-sm"
        >
          <TableHeader>
            {columns.map((column) => (
              <Column
                key={column.id}
                id={column.id}
                isRowHeader={column.isRowHeader === true}
                className={cn(
                  'sticky top-0 z-sticky border-b border-border bg-surface-muted px-4 py-3 text-start text-xs font-semibold tracking-wide text-foreground-muted uppercase',
                  column.className,
                )}
              >
                {column.header}
              </Column>
            ))}
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const id = rowKey(row);
              return (
                <Row
                  key={id}
                  id={id}
                  textValue={rowLabel(row)}
                  className={cn(
                    'group outline-none transition-colors duration-base ease-standard',
                    'data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-brand',
                    open === undefined ? '' : 'cursor-pointer data-hovered:bg-surface-muted',
                  )}
                >
                  {columns.map((column) => (
                    <Cell
                      key={column.id}
                      // A word stays whole however narrow the table: its column keeps room for
                      // it, and the box scrolls. An id or a path says `wrap-anywhere` in its cell.
                      className={cn(
                        'border-b border-border px-4 py-3 align-top wrap-break-word group-last:border-b-0',
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </Cell>
                  ))}
                </Row>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </m.div>
  );
}

/**
 * Below `md`: a card for each row, the row-header column as its title. With `onRowAction` the
 * title is a button whose press area covers the card.
 */
function CardList<T>({ label, columns, rows, rowKey, rowLabel, onRowAction }: ViewProps<T>) {
  const preset = useMotionPreset();
  const title = columns.find((column) => column.isRowHeader === true);
  const facts = columns.filter((column) => column !== title && column.hideOnCard !== true);
  return (
    <ul aria-label={label} className="flex flex-col gap-3 md:hidden">
      {rows.map((row, index) => (
        <m.li
          key={rowKey(row)}
          // Without a button in it, a card that came with "Load more" takes the focus itself.
          {...(onRowAction === undefined ? { tabIndex: -1 } : {})}
          initial={{ opacity: 0, y: preset.rise }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { ...preset.enter, delay: (index % STAGGER_ROWS) * preset.stagger },
          }}
          className={cn(
            'relative flex flex-col gap-2 rounded-xl border border-border bg-surface p-4 shadow-sm',
            onRowAction === undefined
              ? 'outline-none focus-visible:focus-ring'
              : 'transition-colors duration-base ease-standard has-[button:hover]:bg-surface-muted has-[button:focus-visible]:focus-ring',
          )}
        >
          {onRowAction === undefined ? (
            <span className="font-semibold wrap-anywhere">
              {title === undefined ? rowLabel(row) : title.cell(row)}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                onRowAction(row);
              }}
              className="min-h-11 text-start font-semibold wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-xl"
            >
              {title === undefined ? rowLabel(row) : title.cell(row)}
            </button>
          )}
          {facts.length === 0 ? null : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {facts.map((column) => (
                <Fragment key={column.id}>
                  <dt className="text-foreground-muted">{column.header}</dt>
                  <dd className="min-w-0 wrap-anywhere">{column.cell(row)}</dd>
                </Fragment>
              ))}
            </dl>
          )}
        </m.li>
      ))}
    </ul>
  );
}

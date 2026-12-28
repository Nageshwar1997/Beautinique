# @beautinique/frontend-data-table

The data table of the Beautinique staff apps: a sticky header, cursor pages and cards on a phone.

## Install

```sh
npm install @beautinique/frontend-data-table
```

Import the package's Tailwind CSS in every app and playground that shows its components, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-data-table/tailwind.css';
```

## Usage

```tsx
import {
  DataTable,
  HiddenValue,
  ListShortcuts,
  useUrlFilters,
  type DataColumn,
} from '@beautinique/frontend-data-table';

const COLUMNS: DataColumn<Order>[] = [
  { id: 'id', header: 'Order', cell: (order) => order.id, isRowHeader: true },
  { id: 'city', header: 'City', cell: (order) => order.city },
  { id: 'total', header: 'Total', cell: (order) => order.total, hideOnCard: true },
];

// The filters live in the address: a link opens the list as it was, Back undoes a change.
const [filters, setFilters] = useUrlFilters(['q', 'status'] as const);

<DataTable
  label="Orders"
  columns={COLUMNS}
  rows={orders}
  rowKey={(order) => order.id}
  onRowAction={openInSheet}
  isLoading={pages.isPending}
  error={pages.isLoadingError ? <Alert tone="error">…</Alert> : undefined}
  empty="No orders match."
  hasMore={pages.hasNextPage}
  isLoadingMore={pages.isFetchingNextPage}
  onLoadMore={() => void pages.fetchNextPage()}
/>;

// `/` goes to the search, `?` lists the keys.
<ListShortcuts searchRef={searchRef} />;

// A hidden fact: the value only after a reason, which the app's route keeps in audit (DS-10.5).
<HiddenValue label="Phone" masked="98••• •••45" reasons={REASONS} onReveal={revealPhone} />;
```

`error` takes the place of the rows, so give it only while there are none (`isLoadingError`). A later page that fails (`pages.isFetchNextPageError`) is said beside the table: the rows and "Load more" stay.

## API

- `DataTable<T>` (`label`, `columns`, `rows`, `rowKey`, `onRowAction?`, `rowLabel?`, `isLoading?`, `loadingLabel?`, `error?`, `empty`, `emptySoFar?`, `hasMore?`, `isLoadingMore?`, `onLoadMore?`, `loadMoreLabel?`, `className?`): from `md` up react-aria's table (arrow keys between rows, Enter opens a row), its header sticky while the box scrolls inside (DS-6.14); below `md` a card for each row, the row-header column as the card's title. "Load more" under both while there is a next page. With the last page the button goes, and the focus it had goes to the first row that came. With no row yet and a next page the list says `emptySoFar` ("Nothing in the part searched so far."), with "Load more" under it: a page of a search in parts may be empty.
- `DataColumn<T>` (`id`, `header`, `cell`, `isRowHeader?`, `hideOnCard?`, `className?`): one column. A word of a cell stays whole on a narrow table, whose box scrolls; an id or a path in it says `wrap-anywhere` itself.
- `useUrlFilters(keys)`: the given filters of the address and a function that changes some of them (`''` or `undefined` takes one out; `{ replace: true }` leaves no step for Back). Give the keys as a constant. A text field the person types into keeps its own text and sends it to the address, so fast typing loses no key.
- `ListShortcuts` (`searchRef?`, `shortcuts?`), or `useListShortcuts` with `ShortcutsDialog`: `/` focuses the search, `?` opens the list of keys (`LIST_SHORTCUTS`). No key fires while the person types in a field, or with Ctrl, Alt or Meta.
- `HiddenValue` (`label`, `masked`, `reasons`, `onReveal`): the masked form with "Show details"; the dialog asks for a reason of the list and 10 to 300 characters (`REVEAL_NOTE_MIN`, `REVEAL_NOTE_MAX`), then shows what `onReveal` gives. The value is shown in place, takes the focus so that a screen reader reads it, and is never kept.

## Development

- `npm test -w @beautinique/frontend-data-table`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-data-table`: the playground in Chromium (port 4319), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-data-table`: the playground (port 5181).

## Visibility

Really: **public**. It is a generic table, filters and keys for lists; it holds no secret and decides nothing (the app's routes and the server do). Every package is published publicly (D-445); this is only to understand it.

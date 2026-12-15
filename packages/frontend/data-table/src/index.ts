// The lists of the staff apps (DS-5.6, DS-6.2, D-517): a table with a sticky header and cards on a
// phone, cursor pages with "Load more", the filters in the address, hidden facts behind "Show
// details" (DS-10.5), and the keys `/` and `?`.
export const PACKAGE_NAME = '@beautinique/frontend-data-table';

export { DataTable, type DataColumn, type DataTableProps } from './data-table.tsx';
export {
  LIST_SHORTCUTS,
  ListShortcuts,
  ShortcutsDialog,
  useListShortcuts,
  type ListShortcutsOptions,
  type ListShortcutsProps,
  type Shortcut,
  type ShortcutsDialogProps,
} from './shortcuts.tsx';
export {
  HiddenValue,
  REVEAL_NOTE_MAX,
  REVEAL_NOTE_MIN,
  type HiddenValueProps,
  type RevealWhy,
} from './hidden-value.tsx';
export {
  useUrlFilters,
  type UrlFilters,
  type UrlFiltersChange,
  type UrlFiltersSetOptions,
} from './url-filters.ts';

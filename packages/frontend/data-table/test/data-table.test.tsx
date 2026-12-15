import { UiProvider } from '@beautinique/frontend-components';
import { within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DataTable, type DataColumn } from '../src/data-table.tsx';
import { PACKAGE_NAME } from '../src/index.ts';
import { renderWithUi } from './render.tsx';

interface Entry {
  id: string;
  action: string;
  who: string;
  at: string;
}

const ENTRIES: Entry[] = [
  { id: 'e1', action: 'identity.allowlist.added', who: 'You', at: '15 Dec 2026, 9:30 am' },
  { id: 'e2', action: 'gateway.backup.recorded', who: '…a1b2c3', at: '15 Dec 2026, 9:10 am' },
];

const COLUMNS: DataColumn<Entry>[] = [
  { id: 'action', header: 'Action', cell: (row) => row.action, isRowHeader: true },
  { id: 'who', header: 'Who', cell: (row) => row.who },
  { id: 'at', header: 'When', cell: (row) => row.at, hideOnCard: true },
];

const base = {
  label: 'Audit entries',
  columns: COLUMNS,
  rowKey: (row: Entry) => row.id,
  empty: 'No entries in this window.',
};

describe('@beautinique/frontend-data-table', () => {
  it('exports its name', () => {
    expect(PACKAGE_NAME).toBe('@beautinique/frontend-data-table');
  });
});

describe('DataTable', () => {
  it('lists the rows as a table with a header, the row header first (DS-6.2)', () => {
    const { getByRole } = renderWithUi(<DataTable {...base} rows={ENTRIES} />);
    const table = getByRole('grid', { name: 'Audit entries' });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual(['Action', 'Who', 'When']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByRole('rowheader')).toHaveTextContent(
      'identity.allowlist.added',
    );
  });

  it('makes a card of each row for a phone: the row header its title, the rest as facts', () => {
    const { getByRole } = renderWithUi(<DataTable {...base} rows={ENTRIES} />);
    const list = getByRole('list', { name: 'Audit entries' });
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    const first = cards[0] as HTMLElement;
    expect(within(first).getByText('identity.allowlist.added')).toHaveClass('font-semibold');
    expect(within(first).getByText('Who')).toBeInTheDocument();
    // A fact that only a wide screen has room for stays off the card.
    expect(within(first).queryByText('When')).toBeNull();
  });

  it('opens a row from the table with Enter and from a card with a press', async () => {
    const onRowAction = vi.fn();
    const { getByRole, getAllByRole, user } = renderWithUi(
      <DataTable {...base} rows={ENTRIES} onRowAction={onRowAction} />,
    );
    const table = getByRole('grid', { name: 'Audit entries' });
    const second = within(table).getAllByRole('row')[2] as HTMLElement;
    await user.click(second);
    expect(onRowAction).toHaveBeenLastCalledWith(ENTRIES[1]);
    await user.keyboard('{ArrowUp}{Enter}');
    expect(onRowAction).toHaveBeenLastCalledWith(ENTRIES[0]);
    await user.click(getAllByRole('button', { name: 'gateway.backup.recorded' })[0] as HTMLElement);
    expect(onRowAction).toHaveBeenCalledTimes(3);
  });

  it('names a card without a row header by its label, and has no button without an action', () => {
    const { getByRole, queryAllByRole } = renderWithUi(
      <DataTable
        {...base}
        columns={COLUMNS.filter((column) => column.id !== 'action')}
        rows={ENTRIES}
        rowLabel={(row) => `Entry ${row.id}`}
      />,
    );
    const list = getByRole('list', { name: 'Audit entries' });
    expect(within(list).getByText('Entry e1')).toBeInTheDocument();
    expect(queryAllByRole('button')).toHaveLength(0);
  });

  it('shows shapes of rows while the first page loads, and says so', () => {
    const { getByRole, queryByRole } = renderWithUi(<DataTable {...base} rows={[]} isLoading />);
    expect(getByRole('status')).toHaveTextContent('Loading the audit entries');
    expect(queryByRole('grid')).toBeNull();
  });

  it('shows the error in place of the rows, and the empty text with no rows', () => {
    const failed = renderWithUi(
      <DataTable {...base} rows={ENTRIES} error={<p>The entries did not load</p>} />,
    );
    expect(failed.getByText('The entries did not load')).toBeInTheDocument();
    expect(failed.queryByRole('grid')).toBeNull();
    failed.unmount();
    const empty = renderWithUi(<DataTable {...base} rows={[]} />);
    expect(empty.getByText('No entries in this window.')).toBeInTheDocument();
  });

  it('asks for the next page with "Load more" only while there is one', async () => {
    const onLoadMore = vi.fn();
    const { getByRole, rerender, queryByRole, user } = renderWithUi(
      <DataTable {...base} rows={ENTRIES} hasMore onLoadMore={onLoadMore} />,
    );
    await user.click(getByRole('button', { name: 'Load more' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    rerender(
      <UiProvider motion="staff">
        <DataTable {...base} rows={ENTRIES} hasMore={false} onLoadMore={onLoadMore} />
      </UiProvider>,
    );
    expect(queryByRole('button', { name: 'Load more' })).toBeNull();
  });
});

import {
  Alert,
  Badge,
  Button,
  Sheet,
  TextField,
  UiProvider,
} from '@beautinique/frontend-components';
import { SearchIcon } from '@beautinique/frontend-icons';
import { PlaygroundSection, PlaygroundShell } from '@beautinique/frontend-test-utils/playground';
import { StrictMode, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';

import {
  DataTable,
  HiddenValue,
  ListShortcuts,
  useUrlFilters,
  type DataColumn,
} from '../src/index.ts';
import './styles.css';

// A mock staff list (CR-25): orders with a search in the address, a page at a time, a detail in a
// side sheet, a hidden phone and the keys `/` and `?`. The data is made up here.

interface Order {
  id: string;
  customer: string;
  phone: string;
  city: string;
  status: 'Placed' | 'Packed' | 'Delivered';
  total: string;
}

const CITIES = ['Pune', 'Mumbai', 'Nashik', 'Thiruvananthapuram'] as const;
const STATUSES = ['Placed', 'Packed', 'Delivered'] as const;

const ORDERS: readonly Order[] = Array.from({ length: 23 }, (_, index) => ({
  id: `BQ-${String(1041 + index)}`,
  customer: `R••• K•••`,
  phone: `98••• •••${String(10 + index)}`,
  city: CITIES[index % CITIES.length] ?? 'Pune',
  status: STATUSES[index % STATUSES.length] ?? 'Placed',
  total: `₹${(450 + index * 37).toLocaleString('en-IN')}.00`,
}));

const PAGE = 8;
const STATUS_TONE = { Placed: 'info', Packed: 'warning', Delivered: 'success' } as const;
const FILTER_KEYS = ['q'] as const;

const COLUMNS: DataColumn<Order>[] = [
  { id: 'id', header: 'Order', cell: (order) => order.id, isRowHeader: true, className: 'w-32' },
  { id: 'customer', header: 'Customer', cell: (order) => order.customer },
  { id: 'city', header: 'City', cell: (order) => order.city },
  {
    id: 'status',
    header: 'Status',
    cell: (order) => <Badge tone={STATUS_TONE[order.status]}>{order.status}</Badge>,
  },
  {
    id: 'total',
    header: 'Total',
    cell: (order) => order.total,
    className: 'text-end tabular-nums',
    hideOnCard: true,
  },
];

function Orders() {
  const search = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  // The field keeps its own text while the person types; the address follows it.
  const [text, setText] = useState(filters.q ?? '');
  const [pages, setPages] = useState(1);
  const [shown, setShown] = useState<Order | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const query = text.trim().toLowerCase();
  const matching = useMemo(
    () =>
      query === ''
        ? ORDERS
        : ORDERS.filter((order) => `${order.id} ${order.city}`.toLowerCase().includes(query)),
    [query],
  );
  const rows = matching.slice(0, pages * PAGE);
  return (
    <div className="flex flex-col gap-4">
      <TextField
        label="Search orders"
        description="An order number or a city. Press / to come here, ? for the keys."
        startIcon={<SearchIcon size={20} />}
        inputRef={search}
        value={text}
        onChange={(next) => {
          setText(next);
          setFilters({ q: next }, { replace: true });
          setPages(1);
        }}
      />
      <DataTable
        label="Orders"
        columns={COLUMNS}
        rows={rows}
        rowKey={(order) => order.id}
        onRowAction={(order) => {
          setShown(order);
          setSheetOpen(true);
        }}
        empty="No orders match the search."
        hasMore={rows.length < matching.length}
        onLoadMore={() => {
          setPages((count) => count + 1);
        }}
      />
      <ListShortcuts searchRef={search} />
      <Sheet
        title={shown?.id ?? 'Order'}
        isOpen={sheetOpen && shown !== null}
        onOpenChange={setSheetOpen}
      >
        {shown === null ? null : (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-foreground-muted">Customer</dt>
            <dd className="font-medium">{shown.customer}</dd>
            <dt className="text-foreground-muted">Phone</dt>
            <dd className="font-medium">
              <HiddenValue
                label="Phone"
                masked={shown.phone}
                reasons={['A customer asked for help', 'A delivery is stuck']}
                onReveal={() => Promise.resolve(shown.phone.replaceAll('•', '7'))}
              />
            </dd>
            <dt className="text-foreground-muted">Total</dt>
            <dd className="font-medium tabular-nums">{shown.total}</dd>
          </dl>
        )}
      </Sheet>
    </div>
  );
}

function States() {
  const [failed, setFailed] = useState(true);
  return (
    <div className="flex flex-col gap-6">
      <DataTable
        label="Loading orders"
        columns={COLUMNS}
        rows={[]}
        rowKey={(o) => o.id}
        empty=""
        isLoading
      />
      <DataTable
        label="Failed orders"
        columns={COLUMNS}
        rows={[]}
        rowKey={(o) => o.id}
        empty="No orders yet."
        {...(failed
          ? {
              error: (
                <Alert
                  tone="error"
                  title="The orders did not load"
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onPress={() => {
                        setFailed(false);
                      }}
                    >
                      Try again
                    </Button>
                  }
                >
                  The server did not answer in time.
                </Alert>
              ),
            }
          : {})}
      />
    </div>
  );
}

function Page() {
  return (
    <UiProvider motion="staff">
      <PlaygroundShell title="@beautinique/frontend-data-table">
        <h1 className="font-display text-3xl font-semibold">Data table</h1>
        <PlaygroundSection title="A list with search, pages and a detail">
          <Orders />
        </PlaygroundSection>
        <PlaygroundSection title="Loading, a failure and an empty list">
          <States />
        </PlaygroundSection>
      </PlaygroundShell>
    </UiProvider>
  );
}

const router = createBrowserRouter([{ path: '*', element: <Page /> }]);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}

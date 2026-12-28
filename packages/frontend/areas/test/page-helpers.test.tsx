import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { StepUpCancelled } from '@beautinique/frontend-auth-ui';
import { renderUi } from '@beautinique/frontend-test-utils';
import { logisticsRoutes } from '@beautinique/shared-contracts';
import { screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { useState } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  ConfirmDialog,
  NextPageProblem,
  dayWords,
  isReadAgain,
  momentWords,
  useFocusAfterChange,
} from '../src/index.ts';

// What the lists and dialogs of a staff app's own pages have in common.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

describe('days and times in words', () => {
  it("are India's, the en-IN way", () => {
    expect(dayWords('2026-12-14')).toBe('14 Dec 2026');
    expect(momentWords('2026-12-13T20:00:00.000Z')).toBe('14 Dec 2026, 1:30 am');
  });
});

describe('ConfirmDialog (DS-6.12)', () => {
  const show = (isPending: boolean) => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const { user } = renderUi(
      <ConfirmDialog
        title="Take it away?"
        isOpen
        isPending={isPending}
        confirm="Take away"
        onConfirm={onConfirm}
        onClose={onClose}
      >
        <p>It works at once.</p>
      </ConfirmDialog>,
    );
    return { user, onConfirm, onClose };
  };

  it('asks, and closes by its other button or Escape', async () => {
    const { user, onConfirm, onClose } = show(false);
    await user.click(screen.getByRole('button', { name: 'Take away' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays while its action waits for the answer', async () => {
    const { user, onClose } = show(true);
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});

describe('useFocusAfterChange (DS-8.4)', () => {
  function List({ onTake }: { onTake?: () => void }) {
    const [rows, setRows] = useState(['a', 'b']);
    const focusAfterChange = useFocusAfterChange(rows);
    return (
      <>
        <h2 id="rows" tabIndex={-1}>
          Rows
        </h2>
        <input aria-label="Elsewhere" />
        {rows.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => {
              onTake?.();
              focusAfterChange(() => document.getElementById('rows'));
              setRows(rows.filter((one) => one !== name));
            }}
          >
            Take {name}
          </button>
        ))}
      </>
    );
  }

  it('the focus goes on when its button goes with the change', async () => {
    const { user } = renderUi(<List />);
    await user.click(screen.getByRole('button', { name: 'Take a' }));
    expect(screen.getByRole('heading', { name: 'Rows' })).toHaveFocus();
  });

  it('stays where the person has taken it', async () => {
    const { user } = renderUi(
      <List
        onTake={() => {
          screen.getByRole('textbox', { name: 'Elsewhere' }).focus();
        }}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Take a' }));
    expect(screen.getByRole('textbox', { name: 'Elsewhere' })).toHaveFocus();
  });
});

describe('a list that comes in pages', () => {
  const failed = (error: unknown) => {
    const fetchNextPage = vi.fn();
    const { user } = renderUi(
      <NextPageProblem
        pages={{ isFetchNextPageError: true, error, fetchNextPage }}
        route={logisticsRoutes.states}
        what="The next rows"
      />,
    );
    return { user, fetchNextPage };
  };

  it('"Load more" that failed says so, and asks for that page alone again', async () => {
    const { user, fetchNextPage } = failed(
      new ApiError(503, 'SERVICE_UNAVAILABLE', 'It is asleep.', null, 'req_test_1'),
    );
    expect(screen.getByText('The next rows did not load')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it('a code dialog closed on purpose says nothing (D-521)', () => {
    failed(new StepUpCancelled());
    expect(screen.queryByText('The next rows did not load')).not.toBeInTheDocument();
  });

  it('the first read and "Load more" are the person’s own act, a read again is not (SR-094)', async () => {
    const client = createQueryClient();
    const queryKey = ['rows'];
    const seen: boolean[] = [];
    const read = () =>
      client.infiniteQuery({
        queryKey,
        queryFn: (context) => {
          seen.push(isReadAgain(context));
          return Promise.resolve({ next: null });
        },
        initialPageParam: null,
        getNextPageParam: () => null,
        staleTime: 0,
      });
    await read();
    await read();
    await waitFor(() => {
      expect(seen).toEqual([false, true]);
    });
  });
});

import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Dialog } from '../src/dialog.tsx';
import {
  DEFAULT_TOAST_TIMEOUT,
  ToastRegion,
  createToastQueue,
  toastTimeout,
} from '../src/toast.tsx';
import { renderWithUi } from './render.tsx';

describe('createToastQueue', () => {
  it('adds toasts with their own ids and tells its listeners', () => {
    const queue = createToastQueue();
    const listener = vi.fn();
    const stop = queue.subscribe(listener);
    const first = queue.add({ title: 'Saved' });
    const second = queue.add({ title: 'Copied' });
    expect(first).not.toBe(second);
    expect(queue.getSnapshot().map((toast) => toast.title)).toEqual(['Saved', 'Copied']);
    expect(listener).toHaveBeenCalledTimes(2);
    queue.close(first);
    expect(queue.getSnapshot().map((toast) => toast.id)).toEqual([second]);
    queue.close('none');
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
    queue.add({ title: 'Later' });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('keeps at most max on screen, closing first one that would close anyway', () => {
    const queue = createToastQueue({ max: 2 });
    queue.add({ title: 'Error', tone: 'error' });
    queue.add({ title: 'Saved' });
    queue.add({ title: 'Copied' });
    expect(queue.getSnapshot().map((toast) => toast.title)).toEqual(['Error', 'Copied']);
    queue.add({ title: 'Second error', tone: 'error' });
    queue.add({ title: 'Third error', tone: 'error' });
    expect(queue.getSnapshot().map((toast) => toast.title)).toEqual([
      'Second error',
      'Third error',
    ]);
    // A new toast always shows, also when it is the only one that would close on its own.
    queue.add({ title: 'Saved' });
    expect(queue.getSnapshot().map((toast) => toast.title)).toEqual(['Third error', 'Saved']);
  });
});

describe('toastTimeout', () => {
  it('keeps errors and toasts with an action until closed (WCAG 2.2.1)', () => {
    expect(toastTimeout({ title: 'Saved' })).toBe(DEFAULT_TOAST_TIMEOUT);
    expect(toastTimeout({ title: 'Failed', tone: 'error' })).toBe(0);
    expect(toastTimeout({ title: 'Deleted', action: { label: 'Undo', onAction: vi.fn() } })).toBe(
      0,
    );
    expect(toastTimeout({ title: 'Quick', timeout: 1000 })).toBe(1000);
    expect(toastTimeout({ title: 'Odd', timeout: -5 })).toBe(0);
  });
});

describe('the time a toast has left', () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  it('shrinks while the toast waits and pauses with it; an error has none', () => {
    const animation = { pause: vi.fn(), play: vi.fn(), cancel: vi.fn() };
    const animate = vi.fn(() => animation);
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true });
    const queue = createToastQueue();
    const { getByRole, unmount } = renderWithUi(<ToastRegion queue={queue} />);
    act(() => {
      queue.add({ title: 'Saved', tone: 'success' });
      queue.add({ title: 'Failed', tone: 'error' });
    });
    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.calls[0]).toEqual([
      [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
      { duration: DEFAULT_TOAST_TIMEOUT, easing: 'linear', fill: 'forwards' },
    ]);
    const [saved] = within(getByRole('region', { name: 'Notifications' })).getAllByRole('listitem');
    fireEvent.pointerEnter(saved as HTMLElement);
    expect(animation.pause).toHaveBeenCalled();
    fireEvent.pointerLeave(saved as HTMLElement);
    expect(animation.play).toHaveBeenCalled();
    unmount();
    expect(animation.cancel).toHaveBeenCalled();
  });

  it('is not drawn with reduced motion (DS-4.12)', () => {
    document.documentElement.dataset.motion = 'reduce';
    const queue = createToastQueue();
    const { getByRole } = renderWithUi(<ToastRegion queue={queue} />);
    act(() => {
      queue.add({ title: 'Saved' });
    });
    const card = getByRole('button', { name: 'Dismiss: Saved' }).closest('li');
    expect(card?.querySelector('.origin-left')).toBeNull();
    delete document.documentElement.dataset.motion;
  });
});

describe('ToastRegion', () => {
  beforeEach(() => {
    document.documentElement.dataset.motion = 'reduce';
  });
  afterEach(() => {
    delete document.documentElement.dataset.motion;
    vi.useRealTimers();
  });

  it('stacks toasts in the order they came and reads each new one once, errors at once', () => {
    const queue = createToastQueue();
    const { getByRole } = renderWithUi(<ToastRegion queue={queue} />);
    const region = getByRole('region', { name: 'Notifications' });
    const assertive = region.querySelector('[aria-live="assertive"]');
    const polite = region.querySelector('[aria-live="polite"]');
    expect(assertive).toBeEmptyDOMElement();
    expect(polite).toBeEmptyDOMElement();

    act(() => {
      queue.add({ title: 'Saved', description: 'Your banner is live.', tone: 'success' });
    });
    expect(polite).toHaveTextContent('Saved. Your banner is live.');
    let error = '';
    act(() => {
      error = queue.add({ title: "Couldn't save", tone: 'error' });
    });
    const [first, second] = within(region).getAllByRole('listitem');
    expect(first).toHaveTextContent('SavedYour banner is live.');
    expect(second).toHaveTextContent("Couldn't save");
    expect(assertive).toHaveTextContent("Couldn't save");
    expect(polite).toHaveTextContent('Saved. Your banner is live.');

    // The same words again are a new node, so they are read again; the old node stays unread.
    const reading = polite?.firstElementChild;
    let again = '';
    act(() => {
      again = queue.add({ title: 'Saved', description: 'Your banner is live.', tone: 'success' });
    });
    expect(polite?.children).toHaveLength(2);
    expect(polite?.firstElementChild).toBe(reading);
    expect(polite?.lastElementChild).toHaveTextContent('Saved. Your banner is live.');

    // A closed toast's node goes, unread; the others stay as they are.
    act(() => {
      queue.close(error);
      queue.close(again);
    });
    expect(assertive).toBeEmptyDOMElement();
    expect(polite?.children).toHaveLength(1);
    expect(polite?.firstElementChild).toBe(reading);
  });

  it('stays read out and pressable over an open dialog, which a press on it leaves open', async () => {
    const queue = createToastQueue();
    const onAction = vi.fn();
    const { getByRole, user } = renderWithUi(
      <>
        <Dialog title="Edit address" isOpen onOpenChange={() => undefined}>
          Body
        </Dialog>
        <ToastRegion queue={queue} />
      </>,
    );
    act(() => {
      queue.add({ title: 'Could not save', tone: 'error', action: { label: 'Retry', onAction } });
    });
    const region = getByRole('region', { name: 'Notifications' });
    // react-aria hides the page outside an open dialog; the toasts are its top layer.
    expect(region.closest('[aria-hidden="true"], [inert]')).toBeNull();
    await user.click(within(region).getByRole('button', { name: 'Retry' }));
    expect(onAction).toHaveBeenCalledOnce();
    expect(getByRole('dialog', { name: 'Edit address' })).toBeInTheDocument();
  });

  it('closes with its button and runs its action', async () => {
    const queue = createToastQueue();
    const onAction = vi.fn();
    const { getByRole, queryByText, user } = renderWithUi(<ToastRegion queue={queue} />);
    act(() => {
      queue.add({ title: 'Deleted', action: { label: 'Undo', onAction } });
      queue.add({ title: 'Copied' });
    });
    await user.click(getByRole('button', { name: 'Undo' }));
    expect(onAction).toHaveBeenCalledOnce();
    await user.click(getByRole('button', { name: 'Dismiss: Copied' }));
    expect(queue.getSnapshot()).toEqual([]);
    await waitFor(() => {
      expect(queryByText('Copied')).toBeNull();
    });
  });

  it('lets go of a pause when the toast that held it goes', async () => {
    const queue = createToastQueue();
    const { getByRole, queryByText } = renderWithUi(<ToastRegion queue={queue} />);
    let error = '';
    act(() => {
      queue.add({ title: 'Saved', timeout: 300 });
      error = queue.add({ title: "Couldn't save", tone: 'error' });
    });
    // The pointer on the error, and focus in it, when it is closed from outside.
    const region = getByRole('region', { name: 'Notifications' });
    fireEvent.pointerEnter(within(region).getAllByRole('listitem')[1] as HTMLElement);
    act(() => {
      getByRole('button', { name: "Dismiss: Couldn't save" }).focus();
    });
    act(() => {
      queue.close(error);
    });
    await waitFor(
      () => {
        expect(queryByText('Saved')).toBeNull();
      },
      { timeout: 3000 },
    );
  });

  it('moves focus from a closing toast to the next, then back where it came from', async () => {
    const queue = createToastQueue();
    const { getByRole, user } = renderWithUi(
      <>
        <button type="button">Before</button>
        <ToastRegion queue={queue} />
      </>,
    );
    act(() => {
      queue.add({ title: 'First', tone: 'error' });
      queue.add({ title: 'Second', tone: 'error' });
      queue.add({ title: 'Third', tone: 'error' });
    });
    await user.click(getByRole('button', { name: 'Before' }));
    await user.tab();
    await user.tab();
    expect(getByRole('button', { name: 'Dismiss: Second' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(getByRole('button', { name: 'Dismiss: Third' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(getByRole('button', { name: 'Dismiss: First' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(getByRole('button', { name: 'Before' })).toHaveFocus();
    expect(queue.getSnapshot()).toEqual([]);
  });

  it('closes on its own after the timeout, and waits while hovered or focused', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const queue = createToastQueue();
    const { getByRole } = renderWithUi(<ToastRegion queue={queue} />);
    act(() => {
      queue.add({ title: 'Saved', timeout: 1000 });
    });
    const region = getByRole('region', { name: 'Notifications' });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    const card = within(region).getByRole('listitem');
    fireEvent.pointerEnter(card);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(queue.getSnapshot()).toHaveLength(1);
    fireEvent.pointerLeave(card);
    const dismiss = getByRole('button', { name: 'Dismiss: Saved' });
    act(() => {
      dismiss.focus();
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(queue.getSnapshot()).toHaveLength(1);
    act(() => {
      dismiss.blur();
    });
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(queue.getSnapshot()).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(queue.getSnapshot()).toHaveLength(0);
  });
});

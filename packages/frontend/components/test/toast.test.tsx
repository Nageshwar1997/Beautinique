import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    const region = getByRole('region', { name: 'Notifications' });
    fireEvent.pointerEnter(region);
    expect(animation.pause).toHaveBeenCalled();
    fireEvent.pointerLeave(region);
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

  it('shows toasts in live lists: errors at once, the rest politely', () => {
    const queue = createToastQueue();
    const { getByRole } = renderWithUi(<ToastRegion queue={queue} />);
    const region = getByRole('region', { name: 'Notifications' });
    act(() => {
      queue.add({ title: 'Saved', description: 'Your banner is live.', tone: 'success' });
      queue.add({ title: "Couldn't save", tone: 'error' });
    });
    const [errors, others] = within(region).getAllByRole('list');
    expect(errors).toHaveAttribute('aria-live', 'assertive');
    expect(errors).toHaveTextContent("Couldn't save");
    expect(others).toHaveAttribute('aria-live', 'polite');
    expect(others).toHaveTextContent('SavedYour banner is live.');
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
    fireEvent.pointerEnter(region);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(queue.getSnapshot()).toHaveLength(1);
    fireEvent.pointerLeave(region);
    fireEvent.focus(getByRole('button', { name: 'Dismiss: Saved' }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(queue.getSnapshot()).toHaveLength(1);
    fireEvent.blur(getByRole('button', { name: 'Dismiss: Saved' }));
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

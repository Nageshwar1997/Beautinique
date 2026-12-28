// Vitest's setup file for component tests (`setupFiles` in vitest.config.ts): jest-dom's matchers,
// such as `toBeInTheDocument`, an empty document after every test, and what jsdom does not have: the
// two methods of a modal `<dialog>`, and `scrollIntoView()`, which does nothing here. jsdom has no
// layout and no top layer either: what is in view, what is over what, what is inert and where the
// focus goes are for a real browser. And a wait is over only once React has had its next turn.
import '@testing-library/jest-dom/vitest';
import { cleanup, configure, getConfig } from '@testing-library/react';
import { afterEach } from 'vitest';

if (typeof HTMLDialogElement !== 'undefined' && !('showModal' in HTMLDialogElement.prototype)) {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      if (!this.open) return;
      this.open = false;
      // As in a browser: told after the call.
      queueMicrotask(() => this.dispatchEvent(new Event('close')));
    },
  });
}

if (typeof Element !== 'undefined' && !('scrollIntoView' in Element.prototype)) {
  Object.assign(Element.prototype, {
    scrollIntoView() {
      // Nothing to scroll.
    },
  });
}

// What a wait sees gone, React may clean up after only on its next turn: the page behind a dialog is
// hidden from `getByRole` until then. Testing Library waits for a timer, which on a slow machine comes
// before that turn, so a test that went on at once failed now and then. React takes its turns from
// `setImmediate`; it is kept here, since a test's fake timers replace it.
const nextTurn = setImmediate;
const own = getConfig();
configure({
  asyncWrapper: async (callback) => {
    const result: unknown = await own.asyncWrapper(callback);
    await new Promise<void>((resolve) => {
      nextTurn(resolve);
    });
    return result;
  },
});

afterEach(() => {
  cleanup();
});

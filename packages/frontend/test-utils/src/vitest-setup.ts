// Vitest's setup file for component tests (`setupFiles` in vitest.config.ts): jest-dom's matchers,
// such as `toBeInTheDocument`, an empty document after every test, and the two methods of a modal
// `<dialog>` that jsdom does not have. jsdom has no top layer either: what is over what, what is
// inert and where the focus goes are for a real browser.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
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

afterEach(() => {
  cleanup();
});

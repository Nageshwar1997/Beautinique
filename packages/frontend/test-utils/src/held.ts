import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { expect } from 'vitest';

// A change that is on its way: its answer waits until the test lets it fail, so a test can look at
// the page in between.

export interface HeldReply {
  /** The route's answer: a promise that waits. */
  reply: () => Promise<never>;
  /** Was the route called, and is its answer still on its way? */
  isWaiting: () => boolean;
  /** The answer is here: it failed. */
  fail: (error: Error) => void;
}

/** An answer that stays on its way until `fail`. */
export function heldReply(): HeldReply {
  const waiting: ((error: Error) => void)[] = [];
  return {
    reply: () =>
      new Promise<never>((_, reject) => {
        waiting.push(reject);
      }),
    isWaiting: () => waiting.length > 0,
    fail: (error) => {
      for (const reject of waiting.splice(0)) reject(error);
    },
  };
}

export interface HeldDialog {
  user: UserEvent;
  /** The dialog's name, or its side sheet's. */
  name: string;
  /** The button that sends its form, filled in by the test. */
  send: string;
  held: HeldReply;
  /** What the change fails with, its message shown in the form. */
  error: Error;
}

/**
 * Checks that an open dialog stays while its change is on its way: neither Escape nor "Close" nor
 * "Cancel" may take it off, or the failure would find no form and the person would never read it.
 * With the answer here it closes again.
 */
export async function expectDialogHeld({ user, name, send, held, error }: HeldDialog) {
  const element = screen.getByRole('dialog', { name });
  const dialog = within(element);
  // A dialog that closes stays on the page while it leaves, marked by react-aria.
  const expectHeld = (after: string) => {
    const isHeld = element.isConnected && element.closest('[data-exiting]') === null;
    expect(isHeld, `the dialog stays after ${after}`).toBe(true);
  };
  await user.click(dialog.getByRole('button', { name: send }));
  await waitFor(() => {
    expect(held.isWaiting()).toBe(true);
  });
  await user.keyboard('{Escape}');
  expectHeld('Escape');
  for (const button of ['Close', 'Cancel']) {
    await user.click(dialog.getByRole('button', { name: button }));
    expectHeld(`"${button}"`);
  }
  held.fail(error);
  await dialog.findByText(error.message);
  await user.keyboard('{Escape}');
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name })).toBeNull();
  });
}

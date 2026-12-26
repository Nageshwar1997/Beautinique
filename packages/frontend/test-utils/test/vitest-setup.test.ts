import { waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

it("a wait is over only after React's next turn, on a slow machine too", async () => {
  let isCleanedUp = false;
  // A turn of React's scheduler: it takes the box away, and its effects have the turn after.
  setImmediate(() => {
    document.body.replaceChildren();
    setImmediate(() => {
      isCleanedUp = true;
    });
  });
  // The machine is slow right then, so a timer of 0 ms is due before that turn.
  setImmediate(() => {
    const until = performance.now() + 5;
    while (performance.now() < until);
  });
  document.body.append(document.createElement('dialog'));
  await waitFor(() => {
    expect(document.querySelector('dialog')).toBeNull();
  });
  expect(isCleanedUp).toBe(true);
});

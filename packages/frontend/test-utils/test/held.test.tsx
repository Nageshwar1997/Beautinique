import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { expectDialogHeld, heldReply, renderUi, type HeldReply } from '../src/index.ts';

const REFUSED = new Error('The server said no.');

/** A dialog that sends a change; with `stays` it cannot be closed while the change is on its way. */
function Change({ held, stays }: { held: HeldReply; stays: boolean }) {
  const [isOpen, setOpen] = useState(true);
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const close = () => {
    if (!stays || !isSending) setOpen(false);
  };
  if (!isOpen) return <p>Closed</p>;
  return (
    <div
      role="dialog"
      aria-label="Change"
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <button type="button" onClick={close}>
        Close
      </button>
      <button type="button" onClick={close}>
        Cancel
      </button>
      <button
        type="button"
        onClick={() => {
          setSending(true);
          held.reply().catch((error: unknown) => {
            setSending(false);
            setProblem((error as Error).message);
          });
        }}
      >
        Send
      </button>
      <p>{problem}</p>
    </div>
  );
}

const open = (stays: boolean) => {
  const held = heldReply();
  const { user } = renderUi(<Change held={held} stays={stays} />);
  return { user, held, name: 'Change', send: 'Send', error: REFUSED };
};

describe('a change that is on its way', () => {
  it('waits until the test lets it fail, for every call', async () => {
    const held = heldReply();
    expect(held.isWaiting()).toBe(false);
    const answers = Promise.allSettled([held.reply(), held.reply()]);
    expect(held.isWaiting()).toBe(true);
    held.fail(REFUSED);
    expect(held.isWaiting()).toBe(false);
    expect(await answers).toEqual([
      { status: 'rejected', reason: REFUSED },
      { status: 'rejected', reason: REFUSED },
    ]);
  });

  it('passes a dialog that stays while it sends, and closes after', async () => {
    await expectDialogHeld(open(true));
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('fails a dialog that can be closed while it sends', async () => {
    await expect(expectDialogHeld(open(false))).rejects.toThrow();
  });
});

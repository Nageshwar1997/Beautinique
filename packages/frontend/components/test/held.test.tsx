import { expectDialogHeld, heldReply, type HeldReply } from '@beautinique/frontend-test-utils';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { Button } from '../src/button.tsx';
import { Dialog, Sheet } from '../src/dialog.tsx';
import { renderWithUi } from './render.tsx';

// The helper of `frontend-test-utils` with the real dialogs, which stay on the page while they
// leave: it has to see that a dialog is on its way out.

interface ChangeProps {
  Box: typeof Dialog | typeof Sheet;
  held: HeldReply;
  /** Escape and "Close" do nothing while the change is on its way. */
  isGuarded: boolean;
  /** "Cancel" is off while the change is on its way. */
  isCancelOff: boolean;
}

function Change({ Box, held, isGuarded, isCancelOff }: ChangeProps) {
  const [isOpen, setOpen] = useState(true);
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  return (
    <Box
      title="Change"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!isGuarded || !isSending) setOpen(open);
      }}
    >
      <p>{problem}</p>
      <Button
        isDisabled={isCancelOff && isSending}
        onPress={() => {
          setOpen(false);
        }}
      >
        Cancel
      </Button>
      <Button
        onPress={() => {
          setSending(true);
          held.reply().catch((error: unknown) => {
            setSending(false);
            setProblem((error as Error).message);
          });
        }}
      >
        Send
      </Button>
    </Box>
  );
}

describe.each([
  ['Dialog', Dialog],
  ['Sheet', Sheet],
] as const)('expectDialogHeld with a %s', (_, Box) => {
  const check = async (ways: Pick<ChangeProps, 'isGuarded' | 'isCancelOff'>) => {
    const held = heldReply();
    const { user, findByRole } = renderWithUi(<Change Box={Box} held={held} {...ways} />);
    await findByRole('dialog', { name: 'Change' });
    const error = new Error('The server said no.');
    await expectDialogHeld({ user, name: 'Change', send: 'Send', held, error });
  };

  it('passes one that stays while its change is on its way', async () => {
    await check({ isGuarded: true, isCancelOff: true });
  });

  it('fails one that Escape takes away', async () => {
    await expect(check({ isGuarded: false, isCancelOff: true })).rejects.toThrow(
      'the dialog stays after Escape',
    );
  });

  it('fails one that "Cancel" takes away', async () => {
    await expect(check({ isGuarded: true, isCancelOff: false })).rejects.toThrow(
      'the dialog stays after "Cancel"',
    );
  });
});

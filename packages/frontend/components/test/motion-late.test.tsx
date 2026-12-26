import { act, waitFor } from '@testing-library/react';
import { domMax, m } from 'motion/react';
import { use, useState } from 'react';
import { expect, it, vi } from 'vitest';

import { Dialog, Sheet } from '../src/dialog.tsx';
import { renderWithUi } from './render.tsx';

/** A promise that the test settles. */
const { features, rest } = vi.hoisted(() => {
  const held = () => {
    let come: () => void = () => undefined;
    const here = new Promise<void>((resolve) => {
      come = resolve;
    });
    return { here, come };
  };
  return { features: held(), rest: held() };
});
vi.mock('../src/motion-features.ts', async () => {
  await features.here;
  return { default: domMax };
});

// `LazyMotion` takes the features up in a render that a key interrupts, and what that render made of
// the dialog stays. The last part of this page holds that render, as the rest of a long page does.
it("a dialog or a sheet that closes as motion's features come goes away (DS-4.11)", async () => {
  let isComing = false;
  const Rest = m.create(function Rest() {
    if (isComing) use(rest.here);
    return null;
  });
  let close: () => void = () => undefined;
  function Page() {
    const [isOpen, setIsOpen] = useState(true);
    close = () => {
      setIsOpen(false);
    };
    return (
      <>
        <Dialog title="Dialog" isOpen={isOpen}>
          Text
        </Dialog>
        <Sheet title="Sheet" isOpen={isOpen}>
          Text
        </Sheet>
      </>
    );
  }
  const { queryAllByRole } = renderWithUi(
    <>
      <Page />
      <Rest />
    </>,
  );
  const dialogs = () => queryAllByRole('dialog', { hidden: true });
  expect(dialogs()).toHaveLength(2);

  await act(async () => {
    isComing = true;
    features.come();
    await import('../src/motion-features.ts');
  });
  await act(async () => {
    close();
    await Promise.resolve();
  });
  await act(async () => {
    rest.come();
    await rest.here;
  });
  await waitFor(() => {
    expect(dialogs()).toEqual([]);
  });
});

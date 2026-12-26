import type { RenderUiResult } from '@beautinique/frontend-test-utils';
import { createEvent, fireEvent, waitFor, within } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Button } from '../src/button.tsx';
import { Dialog, Sheet } from '../src/dialog.tsx';
import {
  Menu,
  MenuItem,
  MenuSection,
  MenuSeparator,
  Popover,
  Tooltip,
  TooltipTrigger,
} from '../src/popover.tsx';
import { DialogTrigger, MenuTrigger } from '../src/index.ts';
import { Select } from '../src/select.tsx';
import { renderWithUi } from './render.tsx';

// With reduced motion the presets are instant, so the way out takes no time in these tests; one
// test keeps the staff preset's real timing.
beforeEach(() => {
  document.documentElement.dataset.motion = 'reduce';
});
afterEach(() => {
  delete document.documentElement.dataset.motion;
});

describe('Dialog', () => {
  it('opens from its trigger, is named by its title and gives the focus back (DS-6.3)', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Edit profile</Button>
        <Dialog title="Edit profile" description="Changes show at once.">
          {(close) => <Button onPress={close}>Done</Button>}
        </Dialog>
      </DialogTrigger>,
    );
    const trigger = getByRole('button', { name: 'Edit profile' });
    await user.click(trigger);
    const dialog = getByRole('dialog', { name: 'Edit profile' });
    expect(dialog).toHaveAccessibleDescription('Changes show at once.');
    await user.click(getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
    // react-aria gives the focus back on the next frame.
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('closes with Escape and with its close button', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Open</Button>
        <Dialog title="Details">Text</Dialog>
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Open' }));
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
    await user.click(getByRole('button', { name: 'Open' }));
    await user.click(getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
  });

  it('as an alert dialog has no close button and waits for an answer', async () => {
    const onDelete = vi.fn();
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button variant="destructive">Delete</Button>
        <Dialog role="alertdialog" title="Delete this banner?">
          {(close) => (
            <Button
              variant="destructive"
              onPress={() => {
                onDelete();
                close();
              }}
            >
              Delete banner
            </Button>
          )}
        </Dialog>
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Delete' }));
    const dialog = getByRole('alertdialog', { name: 'Delete this banner?' });
    expect(queryByRole('button', { name: 'Close' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(dialog).toBeInTheDocument();
    await user.click(getByRole('button', { name: 'Delete banner' }));
    expect(onDelete).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(queryByRole('alertdialog')).toBeNull();
    });
  });

  it('opens without a trigger through isOpen, and merges its class (CR-31)', async () => {
    function Controlled() {
      const [open, setOpen] = useState(true);
      return (
        <Dialog title="Hello" isOpen={open} onOpenChange={setOpen} className="max-w-sheet">
          Body
        </Dialog>
      );
    }
    const { getByRole, queryByRole, user } = renderWithUi(<Controlled />);
    const dialog = getByRole('dialog', { name: 'Hello' });
    const modal = dialog.parentElement;
    expect(modal).toHaveClass('max-w-sheet', 'rounded-xl');
    expect(modal).not.toHaveClass('max-w-dialog');
    await user.click(getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
  });

  it('grows to its size: 384, 512 or 720 px (DS-5.2)', () => {
    const widths = (['sm', undefined, 'lg'] as const).map((size) => {
      const { getByRole, unmount } = renderWithUi(
        <Dialog title="Address" isOpen {...(size === undefined ? {} : { size })}>
          Body
        </Dialog>,
      );
      const width = getByRole('dialog', { name: 'Address' }).parentElement?.className.match(
        /max-w-\S+/g,
      );
      unmount();
      return width;
    });
    expect(widths).toEqual([['max-w-dialog-sm'], ['max-w-dialog'], ['max-w-dialog-lg']]);
  });

  it('puts its actions in the footer, with the close function (DS-6.12)', async () => {
    function Confirm() {
      const [open, setOpen] = useState(true);
      return (
        <Dialog
          title="Remove member"
          isOpen={open}
          onOpenChange={setOpen}
          footer={(close) => <Button onPress={close}>Keep</Button>}
        >
          They lose access.
        </Dialog>
      );
    }
    const { getByRole, queryByRole, user } = renderWithUi(<Confirm />);
    const keep = getByRole('button', { name: 'Keep' });
    expect(keep.parentElement).toHaveClass('flex-col-reverse', 'sm:flex-row', 'sm:justify-end');
    await user.click(keep);
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
  });

  it('takes a plain footer too, and dims the page behind (DS-2.12)', () => {
    const { getByRole } = renderWithUi(
      <Dialog title="Note" isOpen footer={<Button>Done</Button>}>
        Body
      </Dialog>,
    );
    expect(getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(getByRole('dialog').closest('.bg-overlay\\/60')).not.toBeNull();
  });

  it('leaves with the staff preset too, when motion is not reduced', async () => {
    delete document.documentElement.dataset.motion;
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Open</Button>
        <Dialog title="Moving">Text</Dialog>
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Open' }));
    expect(getByRole('dialog', { name: 'Moving' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
  });

  it('lets go of the focus as it fades, then gives it back to the trigger', async () => {
    delete document.documentElement.dataset.motion;
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Open</Button>
        <Dialog title="Leaving">Text</Dialog>
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Open' }));
    const dialog = getByRole('dialog', { name: 'Leaving' });
    await user.keyboard('{Escape}');
    expect(dialog.closest('[data-exiting]')).not.toBeNull();
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(getByRole('button', { name: 'Open' })).toHaveFocus();
    });
  });

  describe('focusAfter: the focus once the opener is gone (DS-8.4)', () => {
    /** A line with its "Remove", which goes with the line. */
    function Line() {
      const [removed, setRemoved] = useState(false);
      const count = useRef<HTMLParagraphElement>(null);
      return (
        <>
          <p ref={count} tabIndex={-1}>
            {removed ? 'No lines' : '1 line'}
          </p>
          <DialogTrigger>
            {removed ? null : <Button>Remove</Button>}
            <Dialog
              role="alertdialog"
              title="Remove it?"
              focusAfter={count}
              footer={(close) => (
                <>
                  <Button onPress={close}>No</Button>
                  <Button
                    onPress={() => {
                      setRemoved(true);
                      close();
                    }}
                  >
                    Yes
                  </Button>
                </>
              )}
            >
              It cannot be undone.
            </Dialog>
          </DialogTrigger>
        </>
      );
    }

    it('goes to the element it is given', async () => {
      const { getByRole, getByText, user } = renderWithUi(<Line />);
      await user.click(getByRole('button', { name: 'Remove' }));
      await user.click(getByRole('button', { name: 'Yes' }));
      await waitFor(() => {
        expect(getByText('No lines')).toHaveFocus();
      });
    });

    it('goes back to the opener that is still there', async () => {
      const { getByRole, user } = renderWithUi(<Line />);
      await user.click(getByRole('button', { name: 'Remove' }));
      await user.click(getByRole('button', { name: 'No' }));
      await waitFor(() => {
        expect(getByRole('button', { name: 'Remove' })).toHaveFocus();
      });
    });

    it('stays in the sheet it was opened from, not on the button behind that', async () => {
      const { getByRole, getByText, user } = renderWithUi(
        <DialogTrigger>
          <Button>Open the order</Button>
          <Sheet title="Order">
            <Line />
          </Sheet>
        </DialogTrigger>,
      );
      await user.click(getByRole('button', { name: 'Open the order' }));
      await user.click(getByRole('button', { name: 'Remove' }));
      await user.click(getByRole('button', { name: 'Yes' }));
      await waitFor(() => {
        expect(getByText('No lines')).toHaveFocus();
      });
      expect(getByRole('dialog', { name: 'Order' })).toBeInTheDocument();
    });
  });
});

describe('On a slow device, where the page behind is freed after the focus is asked back', () => {
  // What a browser does with `inert`, on jsdom's `aria-hidden`: nothing in it takes the focus. And the
  // frame react-aria asks in comes before the effect that frees the page.
  const refused = vi.fn();
  beforeEach(() => {
    refused.mockClear();
    const focus = Reflect.get<HTMLElement, 'focus'>(HTMLElement.prototype, 'focus');
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options,
    ) {
      if (this.closest('[aria-hidden="true"]') === null) focus.call(this, options);
      else refused();
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      queueMicrotask(() => {
        callback(performance.now());
      });
      return 0;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const escape = (user: RenderUiResult['user']) => user.keyboard('{Escape}');
  // By a key a popover is gone, and the page free, before the frame that is played late here.
  const pressOutside = (user: RenderUiResult['user']) => user.click(document.body);

  it.each([
    ['a dialog', <Dialog title="Box">Text</Dialog>, escape],
    ['a sheet', <Sheet title="Box">Text</Sheet>, escape],
    ['a popover', <Popover title="Box">Text</Popover>, pressOutside],
  ])('%s still gives it back to its opener', async (_, box, close) => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Open</Button>
        {box}
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Open' }));
    await close(user);
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(getByRole('button', { name: 'Open' })).toHaveFocus();
    });
    expect(refused).toHaveBeenCalled();
  });

  it('a list still gives it back to its field', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <Select label="Size" options={[{ value: 's', label: 'Small' }]} value={null} />,
    );
    const field = getByRole('button', { name: /Size/ });
    await user.click(field);
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('listbox')).toBeNull();
    });
    await waitFor(() => {
      expect(field).toHaveFocus();
    });
    expect(refused).toHaveBeenCalled();
  });

  it('a dialog still gives it to its focusAfter once the opener is gone', async () => {
    function Line() {
      const [removed, setRemoved] = useState(false);
      const count = useRef<HTMLParagraphElement>(null);
      return (
        <>
          <p ref={count} tabIndex={-1}>
            {removed ? 'No lines' : '1 line'}
          </p>
          <DialogTrigger>
            {removed ? null : <Button>Remove</Button>}
            <Dialog title="Remove it?" focusAfter={count}>
              {(close) => (
                <Button
                  onPress={() => {
                    setRemoved(true);
                    close();
                  }}
                >
                  Yes
                </Button>
              )}
            </Dialog>
          </DialogTrigger>
        </>
      );
    }
    const { getByRole, getByText, user } = renderWithUi(<Line />);
    await user.click(getByRole('button', { name: 'Remove' }));
    await user.click(getByRole('button', { name: 'Yes' }));
    await waitFor(() => {
      expect(getByText('No lines')).toHaveFocus();
    });
    expect(refused).toHaveBeenCalled();
  });
});

describe('A dialog in a sheet, each open by its own state', () => {
  function Order({ told }: { told: (what: string, open: boolean) => void }) {
    const [open, setOpen] = useState(false);
    const [asking, setAsking] = useState(false);
    return (
      <>
        <Button
          onPress={() => {
            setOpen(true);
          }}
        >
          Open the order
        </Button>
        <Sheet
          title="Order"
          isOpen={open}
          onOpenChange={(next) => {
            told('order', next);
            setOpen(next);
          }}
        >
          <Button
            onPress={() => {
              setAsking(true);
            }}
          >
            Change the address
          </Button>
          <Dialog
            title="Change the address?"
            isOpen={asking}
            onOpenChange={(next) => {
              told('question', next);
              setAsking(next);
            }}
            footer={(close) => <Button onPress={close}>No</Button>}
          >
            The hub may change too.
          </Dialog>
        </Sheet>
      </>
    );
  }

  it.each(['No', 'Close', 'Escape', 'a press outside'])('closes alone with %s', async (way) => {
    const told = vi.fn();
    const { getByRole, queryByRole, user } = renderWithUi(<Order told={told} />);
    await user.click(getByRole('button', { name: 'Open the order' }));
    await user.click(getByRole('button', { name: 'Change the address' }));
    const question = getByRole('dialog', { name: 'Change the address?' });
    if (way === 'Escape') await user.keyboard('{Escape}');
    else if (way === 'a press outside') {
      await user.click(question.closest('.z-modal') as HTMLElement);
    } else await user.click(within(question).getByRole('button', { name: way }));
    await waitFor(() => {
      expect(queryByRole('dialog', { name: 'Change the address?' })).toBeNull();
    });
    expect(told.mock.calls).toEqual([['question', false]]);
    expect(getByRole('dialog', { name: 'Order' })).toBeInTheDocument();
    await waitFor(() => {
      expect(getByRole('button', { name: 'Change the address' })).toHaveFocus();
    });
  });

  it.each(['Escape', 'press outside'])('tells once of a second %s as it leaves', async (way) => {
    delete document.documentElement.dataset.motion;
    const told = vi.fn();
    const { getByRole, queryByRole, user } = renderWithUi(<Order told={told} />);
    await user.click(getByRole('button', { name: 'Open the order' }));
    await user.click(getByRole('button', { name: 'Change the address' }));
    const question = getByRole('dialog', { name: 'Change the address?' });
    const backdrop = question.closest('.z-modal') as HTMLElement;
    const press = () => (way === 'Escape' ? user.keyboard('{Escape}') : user.click(backdrop));
    await press();
    expect(question.closest('[data-exiting]')).not.toBeNull();
    await press();
    await waitFor(() => {
      expect(queryByRole('dialog', { name: 'Change the address?' })).toBeNull();
    });
    expect(told.mock.calls).toEqual([['question', false]]);
    expect(getByRole('dialog', { name: 'Order' })).toBeInTheDocument();
  });
});

describe('Sheet', () => {
  it('slides in as a dialog from its side and closes', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Menu</Button>
        <Sheet side="start" title="Menu">
          Links
        </Sheet>
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Menu' }));
    const dialog = getByRole('dialog', { name: 'Menu' });
    expect(dialog.parentElement).toHaveClass('inset-s-0', 'max-w-sheet');
    await user.click(getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
  });

  it("comes up from the bottom, above a phone's keyboard", async () => {
    const { getByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Filters</Button>
        <Sheet side="bottom" title="Filters">
          Choices
        </Sheet>
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Filters' }));
    const panel = getByRole('dialog', { name: 'Filters' }).parentElement;
    // The keyboard's place is its padding, and the backdrop is the whole screen: no strip of the page
    // shows under it (the browser test has the heights).
    expect(panel).toHaveClass(
      'absolute',
      'bottom-0',
      'pb-[max(0px,100dvh-var(--visual-viewport-height))]',
    );
    expect(panel?.closest('.z-modal')).toHaveClass('fixed', 'inset-0');
  });
});

describe('Popover', () => {
  it('opens a named dialog by its trigger and closes with Escape', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <DialogTrigger>
        <Button>Filters</Button>
        <Popover title="Filters" hideTitle>
          {(close) => <Button onPress={close}>Apply</Button>}
        </Popover>
      </DialogTrigger>,
    );
    await user.click(getByRole('button', { name: 'Filters' }));
    expect(getByRole('dialog', { name: 'Filters' })).toBeInTheDocument();
    await user.click(getByRole('button', { name: 'Apply' }));
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
  });
});

describe('Menu', () => {
  it('lists its items, runs the chosen one and closes', async () => {
    const onAction = vi.fn();
    const { getByRole, queryByRole, user } = renderWithUi(
      <MenuTrigger>
        <Button>Account</Button>
        <Menu aria-label="Account" onAction={onAction}>
          <MenuSection title="Signed in">
            <MenuItem id="profile">Profile</MenuItem>
          </MenuSection>
          <MenuSeparator />
          <MenuItem id="sign-out" tone="destructive" icon={<span>!</span>}>
            Sign out
          </MenuItem>
        </Menu>
      </MenuTrigger>,
    );
    await user.click(getByRole('button', { name: 'Account' }));
    const menu = getByRole('menu', { name: 'Account' });
    expect(menu).toHaveTextContent('Signed in');
    const signOut = getByRole('menuitem', { name: 'Sign out' });
    expect(signOut).toHaveClass('text-error');
    await user.click(signOut);
    expect(onAction.mock.calls[0]?.[0]).toBe('sign-out');
    await waitFor(() => {
      expect(queryByRole('menu')).toBeNull();
    });
  });

  it('lets go of the focus as it fades: no item lights up after a click outside', async () => {
    delete document.documentElement.dataset.motion;
    const { getByRole, getAllByRole, queryByRole, user } = renderWithUi(
      <MenuTrigger>
        <Button>Account</Button>
        <Menu aria-label="Account">
          <MenuItem id="profile">Profile</MenuItem>
          <MenuItem id="orders">Orders</MenuItem>
        </Menu>
      </MenuTrigger>,
    );
    const trigger = getByRole('button', { name: 'Account' });
    await user.click(trigger);
    const menu = getByRole('menu', { name: 'Account' });
    const items = getAllByRole('menuitem');
    await user.click(document.body);
    expect(menu.closest('[data-exiting]')).not.toBeNull();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    for (const item of items) expect(item).not.toHaveAttribute('data-focused');
    await waitFor(() => {
      expect(queryByRole('menu')).toBeNull();
    });
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('goes at once when a key closes it, and the focus is back before the next key (DS-4.11)', async () => {
    delete document.documentElement.dataset.motion;
    const { getByRole, queryByRole, user } = renderWithUi(
      <MenuTrigger>
        <Button>Account</Button>
        <Menu>
          <MenuItem id="profile">Profile</MenuItem>
        </Menu>
      </MenuTrigger>,
    );
    for (const keys of ['{Escape}', '{ArrowDown}{Enter}']) {
      await user.click(getByRole('button', { name: 'Account' }));
      expect(getByRole('menu')).toBeInTheDocument();
      await user.keyboard(keys);
      expect(queryByRole('menu')).toBeNull();
      expect(getByRole('button', { name: 'Account' })).toHaveFocus();
    }
  });

  it('gives the focus back to its button after a dialog that an item opened by a key', async () => {
    function Account() {
      const [asking, setAsking] = useState(false);
      return (
        <>
          <MenuTrigger>
            <Button>Account</Button>
            <Menu
              onAction={() => {
                setAsking(true);
              }}
            >
              <MenuItem id="sign-out">Sign out</MenuItem>
            </Menu>
          </MenuTrigger>
          <Dialog title="Sign out?" isOpen={asking} onOpenChange={setAsking}>
            Text
          </Dialog>
        </>
      );
    }
    const { getByRole, queryByRole, user } = renderWithUi(<Account />);
    await user.tab();
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');
    expect(getByRole('dialog', { name: 'Sign out?' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(getByRole('button', { name: 'Account' })).toHaveFocus();
    });
  });

  it('keeps the focus inside while open when the page behind is pressed, and only then', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <MenuTrigger>
        <Button>Account</Button>
        <Menu aria-label="Account">
          <MenuItem id="profile">Profile</MenuItem>
        </Menu>
      </MenuTrigger>,
    );
    // Whether the browser was kept from moving the focus to where the press landed.
    const kept = (target: Element) => {
      const event = createEvent.mouseDown(target, { button: 0 });
      fireEvent(target, event);
      return event.defaultPrevented;
    };
    expect(kept(document.body)).toBe(false);
    await user.click(getByRole('button', { name: 'Account' }));
    expect(kept(document.body)).toBe(true);
    const behind = document.createElement('div');
    behind.setAttribute('inert', '');
    document.body.append(behind);
    expect(kept(behind)).toBe(true);
    // Out of the inert part, a press on something that takes no focus is kept too (the browser would
    // move the focus to <body>); one on a control behind, or in the box, is not.
    behind.removeAttribute('inert');
    expect(kept(behind)).toBe(true);
    const control = document.createElement('button');
    behind.append(control);
    expect(kept(control)).toBe(false);
    expect(kept(getByRole('menuitem', { name: 'Profile' }))).toBe(false);
    behind.remove();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('menu')).toBeNull();
    });
    expect(kept(document.body)).toBe(false);
  });

  it('moves with the arrow keys from the keyboard', async () => {
    const { getByRole, user } = renderWithUi(
      <MenuTrigger>
        <Button>More</Button>
        <Menu aria-label="More">
          <MenuItem id="a">Archive</MenuItem>
          <MenuItem id="b">Copy link</MenuItem>
        </Menu>
      </MenuTrigger>,
    );
    getByRole('button', { name: 'More' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(getByRole('menuitem', { name: 'Archive' })).toHaveFocus();
    });
    await user.keyboard('{ArrowDown}');
    expect(getByRole('menuitem', { name: 'Copy link' })).toHaveFocus();
  });
});

describe('Tooltip', () => {
  it('shows on keyboard focus, describes its control and hides with Escape (WCAG 1.4.13)', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(
      <TooltipTrigger>
        <Button>Export</Button>
        <Tooltip>Download as CSV</Tooltip>
      </TooltipTrigger>,
    );
    await user.tab();
    const tooltip = await waitFor(() => getByRole('tooltip'));
    expect(tooltip).toHaveTextContent('Download as CSV');
    expect(getByRole('button', { name: 'Export' })).toHaveAccessibleDescription('Download as CSV');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('tooltip')).toBeNull();
    });
  });
});

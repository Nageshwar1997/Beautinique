import { identityPermissions } from '@beautinique/shared-contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { OWNER_PERMISSIONS, fails } from './utils/harness.tsx';
import { card, expectButtonsNamedAsWritten, id, lost, openStaff } from './utils/staff.tsx';

// The page itself, with its people and invites, is tested in `frontend-staff`.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

describe("Master's Staff page (AC-MASTER-6, D-545)", () => {
  it('has everyone, with a reset for each of the others and the roles of the staff to choose', async () => {
    openStaff();
    const first = await card('Asha Patil');
    expect(first.getAllByRole('button')).toHaveLength(4);
    expectButtonsNamedAsWritten(first);
    expect((await card('owner@example.com')).queryByRole('button')).not.toBeInTheDocument();
    const roles = within(screen.getByRole('navigation', { name: 'Roles' }));
    expect(roles.getAllByRole('link').map(({ textContent }) => textContent)).toEqual([
      'Everyone',
      'Master',
      'State Admin',
      'Super Admin',
      'Admin',
      'Seller Ops Lead',
      'Seller Ops Executive',
    ]);
  });

  it('without the right to reset the button is not there', async () => {
    openStaff(
      {},
      {
        permissions: OWNER_PERMISSIONS.filter(
          (name) => name !== identityPermissions.authenticatorReset.name,
        ),
      },
    );
    expect((await card('Asha Patil')).getAllByRole('button')).toHaveLength(3);
  });

  it('a reset shows the setup token once, until it is handed over', async () => {
    const setupToken = 'dummy-setup-token';
    const app = openStaff({
      authenticatorReset: () =>
        Promise.resolve({ setupToken, expiresAt: '2026-12-29T05:00:00.000Z' }),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', {
        name: 'Reset the authenticator of Asha Patil',
      }),
    );
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset' }),
    );
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'The setup token of Asha Patil' }),
    );
    expect(dialog.getByText(setupToken)).toBeInTheDocument();
    expect(app.fake.inputs('authenticatorReset')).toEqual([{ params: { accountId: id(1) } }]);
    await app.user.click(dialog.getByRole('button', { name: 'I gave it to them' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    // Nothing of the app keeps it.
    const kept = app.queryClient.getMutationCache().getAll();
    expect(JSON.stringify(kept.map(({ state }) => state))).not.toContain(setupToken);
    expect(document.body.innerHTML).not.toContain(setupToken);
  });

  it('leaving with a setup token on the screen asks first', async () => {
    const setupToken = 'dummy-setup-token';
    const app = openStaff({
      authenticatorReset: () =>
        Promise.resolve({ setupToken, expiresAt: '2026-12-29T05:00:00.000Z' }),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', {
        name: 'Reset the authenticator of Asha Patil',
      }),
    );
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset' }),
    );
    await screen.findByText(setupToken);
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    // The other tab of the same page would lose it too.
    await act(() => app.router.navigate('/staff?view=invites'));
    const question = { name: 'Leave without the setup token?' };
    await app.user.click(
      within(await screen.findByRole('alertdialog', question)).getByRole('button', {
        name: 'Stay and copy it',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog', question)).not.toBeInTheDocument();
    });
    expect(screen.getByText(setupToken)).toBeInTheDocument();
    expect(app.where()).toBe('/staff');
    await act(() => app.router.navigate('/staff?view=invites'));
    await app.user.click(
      within(await screen.findByRole('alertdialog', question)).getByRole('button', {
        name: 'Leave',
      }),
    );
    await waitFor(() => {
      expect(app.where()).toBe('/staff?view=invites');
    });
    expect(screen.queryByText(setupToken)).not.toBeInTheDocument();
  });

  it('a reset that failed says to do it again', async () => {
    const app = openStaff({ authenticatorReset: fails(lost) });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', {
        name: 'Reset the authenticator of Asha Patil',
      }),
    );
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset' }),
    );
    expect(await screen.findAllByText('No setup token came back')).not.toHaveLength(0);
  });
});

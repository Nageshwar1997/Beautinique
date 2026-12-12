import { renderUi } from '@beautinique/frontend-test-utils';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  Can,
  PermissionsProvider,
  RequirePermission,
  allows,
  createPermissionCheck,
  useCan,
  useCanAll,
  useCanAny,
  type PermissionName,
} from '../src/index.ts';

const READ: PermissionName = 'identity.staff.read';
const INVITE: PermissionName = 'identity.staff.invite';
const AUDIT: PermissionName = 'audit.entry.read';

describe('createPermissionCheck', () => {
  it('answers one, any and all', () => {
    const check = createPermissionCheck([READ, AUDIT]);
    expect(check.can(READ)).toBe(true);
    expect(check.can(INVITE)).toBe(false);
    expect(check.canAny([INVITE, AUDIT])).toBe(true);
    expect(check.canAny([INVITE])).toBe(false);
    expect(check.canAll([READ, AUDIT])).toBe(true);
    expect(check.canAll([READ, INVITE])).toBe(false);
  });

  it('never allows an empty list, so a mistake hides instead of shows', () => {
    const check = createPermissionCheck([READ]);
    expect(check.canAny([])).toBe(false);
    expect(check.canAll([])).toBe(false);
  });

  it('reads any iterable, once', () => {
    const check = createPermissionCheck(new Set([READ]).values());
    expect(check.can(READ)).toBe(true);
    expect(check.can(READ)).toBe(true);
  });

  it('allows() reads each shape of a rule', () => {
    const check = createPermissionCheck([READ]);
    expect(allows(check, { permission: READ })).toBe(true);
    expect(allows(check, { anyOf: [INVITE, READ] })).toBe(true);
    expect(allows(check, { allOf: [INVITE, READ] })).toBe(false);
  });
});

function Probe() {
  const one = useCan(READ);
  const any = useCanAny([INVITE, AUDIT]);
  const all = useCanAll([READ, AUDIT]);
  return <p>{`one ${String(one)}, any ${String(any)}, all ${String(all)}`}</p>;
}

describe('the hooks', () => {
  it('say no to everything without a provider (fail closed)', () => {
    renderUi(<Probe />);
    expect(screen.getByText('one false, any false, all false')).toBeInTheDocument();
  });

  it("read the provider's permissions", () => {
    renderUi(
      <PermissionsProvider permissions={[READ, AUDIT]}>
        <Probe />
      </PermissionsProvider>,
    );
    expect(screen.getByText('one true, any true, all true')).toBeInTheDocument();
  });

  it('follow new permissions', () => {
    const { rerender } = renderUi(
      <PermissionsProvider permissions={[]}>
        <Probe />
      </PermissionsProvider>,
    );
    rerender(
      <PermissionsProvider permissions={[READ]}>
        <Probe />
      </PermissionsProvider>,
    );
    expect(screen.getByText('one true, any false, all false')).toBeInTheDocument();
  });
});

describe('<Can> and <RequirePermission>', () => {
  it('hide a button without the permission, and show it with', () => {
    const { rerender } = renderUi(
      <PermissionsProvider permissions={[READ]}>
        <Can permission={INVITE}>
          <button type="button">Invite staff</button>
        </Can>
      </PermissionsProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Invite staff' })).not.toBeInTheDocument();
    rerender(
      <PermissionsProvider permissions={[READ, INVITE]}>
        <Can permission={INVITE}>
          <button type="button">Invite staff</button>
        </Can>
      </PermissionsProvider>,
    );
    expect(screen.getByRole('button', { name: 'Invite staff' })).toBeInTheDocument();
  });

  it('shows the fallback when there is one', () => {
    renderUi(
      <PermissionsProvider permissions={[READ]}>
        <Can allOf={[READ, AUDIT]} fallback={<p>Read only</p>}>
          <p>Everything</p>
        </Can>
        <Can anyOf={[AUDIT, READ]}>
          <p>Some</p>
        </Can>
      </PermissionsProvider>,
    );
    expect(screen.getByText('Read only')).toBeInTheDocument();
    expect(screen.getByText('Some')).toBeInTheDocument();
    expect(screen.queryByText('Everything')).not.toBeInTheDocument();
  });

  it('guards a page with its fallback', () => {
    renderUi(
      <PermissionsProvider permissions={[READ]}>
        <RequirePermission permission={AUDIT} fallback={<h1>No access</h1>}>
          <h1>Audit</h1>
        </RequirePermission>
      </PermissionsProvider>,
    );
    expect(screen.getByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Audit' })).not.toBeInTheDocument();
  });

  it('a wrong permission name does not compile', () => {
    renderUi(
      // @ts-expect-error: not <service>.<resource>.<action> with a known service
      <Can permission="staff.read">
        <p>Never</p>
      </Can>,
    );
    expect(screen.queryByText('Never')).not.toBeInTheDocument();
  });
});

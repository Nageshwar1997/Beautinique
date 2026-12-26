import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { identityAuditActions } from '@beautinique/shared-contracts';
import { describe, expect, it } from 'vitest';

import {
  PRESET_AHEAD_MS,
  VIEWS,
  auditSearch,
  isReadEntry,
  nearby,
  presetWindow,
  readQuery,
  shortId,
  statusTone,
  who,
  windowProblem,
  type ViewSpec,
} from '../src/audit-views.ts';

const view = (id: string): ViewSpec => {
  const found = VIEWS.find((each) => each.id === id);
  if (found === undefined) throw new Error(`No view ${id}`);
  return found;
};

// The server compares the whole name, so a filter's example has to be one that finds something.
describe("the example in a filter's hint", () => {
  const exampleOf = (id: string, key: string) => {
    const filter = view(id).filters.find((each) => each.key === key);
    return /^Such as (\S+), as a row shows it\.$/.exec(filter?.description ?? '')?.[1] ?? 'none';
  };

  it('is an action that identity writes', () => {
    expect([...identityAuditActions.actions.keys()]).toContain(exampleOf('entries', 'action'));
  });

  it('is a kind that identity records at a sign-in', () => {
    const signIn = join(import.meta.dirname, '../../../backend/identity/src/sign-in.ts');
    expect(readFileSync(signIn, 'utf8')).toContain(`kind: '${exampleOf('security', 'kind')}'`);
  });
});

describe('the windows of the Audit page (D-517 rule 3)', () => {
  it('has the presets of each list, the default among them', () => {
    expect(view('entries').presets.map((each) => each.label)).toEqual([
      'Last 24 hours',
      'Last 7 days',
      'Last 31 days',
    ]);
    expect(view('requests').presets.map((each) => each.label)).toEqual([
      'Last 15 minutes',
      'Last hour',
      'Last 6 hours',
      'Last 24 hours',
    ]);
    for (const each of VIEWS) {
      expect(each.presets.some((preset) => preset.id === each.defaultPreset)).toBe(true);
    }
  });

  it('a read of the audit or the logs is told apart: its changes are its filters', () => {
    expect(isReadEntry({ service: 'audit', action: 'audit.entries.read' })).toBe(true);
    expect(isReadEntry({ service: 'audit', action: 'audit.requestLogs.read' })).toBe(true);
    expect(isReadEntry({ service: 'identity', action: 'audit.entries.read' })).toBe(false);
    expect(isReadEntry({ service: 'audit', action: 'identity.allowlist.added' })).toBe(false);
  });

  it('a preset ends a minute past the read, and keeps its length', () => {
    const now = new Date('2026-12-15T06:30:00.000Z');
    expect(presetWindow(view('requests').presets[1] ?? { id: '', label: '', ms: 0 }, now)).toEqual({
      from: '2026-12-15T05:31:00.000Z',
      to: '2026-12-15T06:31:00.000Z',
    });
    // The longest presets stay within the routes' limits.
    for (const each of VIEWS) {
      for (const preset of each.presets) {
        const window = presetWindow(preset, now);
        expect(Date.parse(window.to) - Date.parse(window.from)).toBe(preset.ms);
        expect(Date.parse(window.to) - now.getTime()).toBe(PRESET_AHEAD_MS);
      }
    }
  });

  it('a custom window has both ends, in order, within the limit of its list', () => {
    const logs = view('requests');
    const entries = view('entries');
    expect(windowProblem(logs, { from: '2026-12-14T00:00:00.000Z' })).toBe('Choose both ends.');
    expect(windowProblem(logs, { from: 'soon', to: 'later' })).toBe('Choose both ends.');
    expect(
      windowProblem(logs, { from: '2026-12-14T06:00:00.000Z', to: '2026-12-14T06:00:00.000Z' }),
    ).toBe('The end is after the start.');
    expect(
      windowProblem(logs, { from: '2026-12-14T00:00:00.000Z', to: '2026-12-15T00:00:01.000Z' }),
    ).toBe('The window is 24 hours or less.');
    expect(
      windowProblem(logs, { from: '2026-12-14T00:00:00.000Z', to: '2026-12-15T00:00:00.000Z' }),
    ).toBeNull();
    expect(
      windowProblem(entries, { from: '2026-11-01T00:00:00.000Z', to: '2026-12-15T00:00:00.000Z' }),
    ).toBe('The window is 31 days or less.');
  });

  it('nearby is the half hour on each side', () => {
    expect(nearby('2026-12-14T05:00:00.000Z')).toEqual({
      from: '2026-12-14T04:30:00.000Z',
      to: '2026-12-14T05:30:00.000Z',
    });
  });
});

describe('the address and the query', () => {
  it('writes a custom window and the filters that have a value', () => {
    const window = { from: '2026-12-14T04:30:00.000Z', to: '2026-12-14T05:30:00.000Z' };
    expect(auditSearch('requests', window, { request: 'req_1', account: '' }).toString()).toBe(
      'view=requests&window=custom&from=2026-12-14T04%3A30%3A00.000Z&to=2026-12-14T05%3A30%3A00.000Z&request=req_1',
    );
    expect(auditSearch('entries', null).toString()).toBe('view=entries');
  });

  it("gives each list's filters their route's names, and a preset its two ends", () => {
    const window = { from: '2026-12-14T00:00:00.000Z', to: '2026-12-15T00:00:00.000Z' };
    const now = new Date('2026-12-15T06:30:00.000Z');
    const preset = { id: '1h', label: 'Last hour', ms: 3_600_000 };
    expect(
      readQuery(
        view('entries'),
        window,
        {
          account: ' acc_1 ',
          action: 'identity.allowlist.added',
          kind: 'x',
        },
        now,
      ),
    ).toEqual({ ...window, accountId: 'acc_1', action: 'identity.allowlist.added' });
    expect(readQuery(view('security'), window, { kind: 'identity.signIn.failed' }, now)).toEqual({
      ...window,
      kind: 'identity.signIn.failed',
    });
    expect(
      readQuery(view('requests'), preset, { request: 'req_1', account: 'acc_1' }, now),
    ).toEqual({ ...presetWindow(preset, now), requestId: 'req_1' });
  });

  it("leaves out a preset for an entry's request, never a window with dates of its own", () => {
    const now = new Date('2026-12-15T06:30:00.000Z');
    const preset = { id: '7d', label: 'Last 7 days', ms: 604_800_000 };
    expect(readQuery(view('entries'), preset, { request: 'req_1' }, now)).toEqual({
      requestId: 'req_1',
    });
    // The days in chunks are found with their window only.
    const october = { from: '2026-10-05T00:00:00.000Z', to: '2026-10-06T00:00:00.000Z' };
    expect(readQuery(view('entries'), october, { request: 'req_1' }, now)).toEqual({
      ...october,
      requestId: 'req_1',
    });
  });
});

describe('who and the status', () => {
  it('says "You", the end of an id, or what stands for no account (D-517 rule 5)', () => {
    expect(shortId('abc')).toBe('abc');
    expect(shortId('6750a1b2c3d4e5f6a7b8c9d0')).toBe('…b8c9d0');
    expect(who('6750a1b2c3d4e5f6a7b8c9d0', '6750a1b2c3d4e5f6a7b8c9d0', 'None')).toBe('You');
    expect(who('000000000000000000000077', 'me', 'None')).toBe('…000077');
    expect(who(null, 'me', 'The system')).toBe('The system');
    expect(who(undefined, 'me', 'Not signed in')).toBe('Not signed in');
  });

  it('colours a status by its class', () => {
    expect([200, 304, 404, 503].map(statusTone)).toEqual(['success', 'info', 'warning', 'error']);
  });
});

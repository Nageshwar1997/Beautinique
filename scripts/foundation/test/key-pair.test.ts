import { describe, expect, test } from 'vitest';

import {
  generateSealingKeyPair,
  openSealed,
  parseOpeningKey,
} from '../../../packages/backend/crypto/src/break-glass.ts';
import { createSealer, parseSealingKey } from '../../../packages/backend/crypto/src/index.ts';
import { holdKeysOf, KeyNotKept, newKeyPair } from '../src/key-pair.ts';
import { blueprintVars } from '../src/memory-measure.ts';

/** A terminal that keeps its lines; the owner pastes back what `paste` makes of the private key. */
function terminalOf(paste: (privateKey: string) => string) {
  const screen: string[] = [];
  const after: string[] = [];
  let cleared = false;
  return {
    /** Everything that was shown before the terminal was cleared, and what stays on it. */
    screen,
    after,
    say(line: string) {
      (cleared ? after : screen).push(line);
    },
    askHidden: () => Promise.resolve(paste(screen[1] ?? '')),
    clear() {
      cleared = true;
    },
  };
}
const plan = {
  id: 'h1',
  publicKeys: ['ONE_HOLD_PUBLIC_KEY', 'TWO_HOLD_PUBLIC_KEY'],
  goesTo: 'Render',
};

describe('a new pair of keys on the owner’s terminal (D-543, D-554 rule 15)', () => {
  test('the private key is shown once and gone from the terminal; its public key is one line for each service', async () => {
    const terminal = terminalOf((privateKey) => privateKey);
    await newKeyPair(plan, terminal);
    const privateKey = terminal.screen[1] ?? '';
    const [says, one, two, ...more] = terminal.after;
    expect(says).toContain('for Render');
    expect(more).toEqual([]);
    expect(terminal.after.join('\n')).not.toContain(privateKey);
    const publicKey = one?.replace('ONE_HOLD_PUBLIC_KEY=', '') ?? '';
    expect(two).toBe(`TWO_HOLD_PUBLIC_KEY=${publicKey}`);
    // The two are one pair: what a service seals, the owner opens.
    const of = { collection: 'accounts', recordId: 'a1' };
    const sealed = createSealer({
      service: 'identity',
      key: parseSealingKey(publicKey, 'ONE_HOLD_PUBLIC_KEY'),
    }).seal({ name: 'Asha' }, of);
    expect(openSealed(sealed, parseOpeningKey(privateKey), { service: 'identity', ...of })).toEqual(
      { name: 'Asha' },
    );
  });

  test.each([
    ['nothing', () => ''],
    ['another key', () => generateSealingKeyPair('h1').privateKey],
  ])('%s pasted back: no public key is given, as nobody has the private one', async (_, paste) => {
    const terminal = terminalOf(paste);
    await expect(newKeyPair(plan, terminal)).rejects.toThrow(KeyNotKept);
    expect(terminal.after).toEqual([]);
    expect(terminal.screen.join('\n')).not.toContain('HOLD_PUBLIC_KEY');
  });
});

describe('the env keys of the legal hold', () => {
  test('are those of every service of render.yaml that seals, and Render asks the owner for each', () => {
    const vars = blueprintVars();
    const keys = holdKeysOf(vars.map(({ key }) => key));
    expect(keys.toSorted()).toEqual([
      'CATALOG_HOLD_PUBLIC_KEY',
      'IDENTITY_HOLD_PUBLIC_KEY',
      'NOTIFY_HOLD_PUBLIC_KEY',
    ]);
    for (const one of vars) if (keys.includes(one.key)) expect(one.value).toBeUndefined();
  });

  test('a list with none is a mistake, not a pair for no one', () => {
    expect(() => holdKeysOf(['BACKUP_PUBLIC_KEY', 'IDENTITY_FIELD_KEYS'])).toThrow(/legal hold/);
  });
});

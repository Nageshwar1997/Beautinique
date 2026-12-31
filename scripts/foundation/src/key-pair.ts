// A new pair of sealing keys on the owner's terminal: the backups' (D-543) and the legal hold's
// (D-554 rule 15). The private key is shown once, and only the owner keeps it: the command asks for
// it back, so that no public key goes to a server whose private key is not kept.
import { generateSealingKeyPair } from '../../../packages/backend/crypto/src/break-glass.ts';

/** The terminal, or a test's stand-in. */
export interface KeyPairTerminal {
  say(line: string): void;
  /** Asks without showing the answer. */
  askHidden(question: string): Promise<string>;
  /** Clears the terminal and what it can scroll back to. */
  clear(): void;
}

export interface KeyPairPlan {
  /** The id of the pair, which its copies carry. */
  id: string;
  /** The env keys that take the public key. */
  publicKeys: readonly string[];
  /** Where their lines go, as the last sentence says it. */
  goesTo: string;
}

export class KeyNotKept extends Error {}

export async function newKeyPair(
  { id, publicKeys, goesTo }: KeyPairPlan,
  terminal: KeyPairTerminal,
): Promise<void> {
  const pair = generateSealingKeyPair(id);
  terminal.say(
    'The private key. Keep it in the password manager and in one offline copy, nowhere else:\n',
  );
  terminal.say(pair.privateKey);
  const back = await terminal.askHidden(
    '\nNow paste it back from the password manager (not shown): ',
  );
  terminal.clear();
  if (back !== pair.privateKey) {
    throw new KeyNotKept('That is not the key: nothing was made. Run the command again.');
  }
  terminal.say(`The password manager has the private key. The public key, for ${goesTo}:\n`);
  for (const key of publicKeys) terminal.say(`${key}=${pair.publicKey}`);
}

const HOLD_KEY = /^[A-Z]+_HOLD_PUBLIC_KEY$/;
/** The env keys of live's services that seal for the legal hold: they have the one pair. */
export function holdKeysOf(names: readonly string[]): string[] {
  const keys = names.filter((name) => HOLD_KEY.test(name));
  if (keys.length === 0) throw new Error('No service of render.yaml has a key of the legal hold.');
  return keys;
}

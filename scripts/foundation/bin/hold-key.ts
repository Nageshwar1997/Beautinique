// The pair of keys of the legal hold (D-554 rule 15, SR-097), once, by the owner in a terminal:
//   npm run hold:key [-- <id>]     h1 when no id is given; a later pair has the next one, h2
// The services seal with the public key what a closed account leaves for the legal hold. Nothing on a
// server can open it: only the private key does, and only the owner has it.
import { parseArgs } from 'node:util';

import { askHidden, clearTerminal, needTerminal } from '../src/backup/terminal.ts';
import { holdKeysOf, newKeyPair } from '../src/key-pair.ts';
import { blueprintVars } from '../src/memory-measure.ts';

try {
  const { positionals } = parseArgs({ allowPositionals: true });
  needTerminal();
  await newKeyPair(
    {
      id: positionals[0] ?? 'h1',
      publicKeys: holdKeysOf(blueprintVars().map(({ key }) => key)),
      goesTo: "each service's env on Render (the same key in all)",
    },
    {
      say: (line) => {
        console.log(line);
      },
      askHidden,
      clear: clearTerminal,
    },
  );
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

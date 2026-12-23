import type { core } from 'zod';

// The CSP has no 'unsafe-eval' (SR-005). Unless jitless is set, zod tries Function('') as it makes
// each object schema, and the browser reports that try as a CSP violation. The contracts make their
// schemas as the chunk of `data.ts` loads, so this is the first import of `main.tsx`, which runs
// before that chunk. An import of `data.ts` is too late: the build puts the contracts before it.
//
// Zod keeps its settings on this global and takes the ones it finds there, so they are written there
// and not with its `config()`, which would bring 3.6 kB of zod into the first load (D-542 rule 1).
// A test holds zod to the name.
const settings: core.$ZodConfig = { jitless: true };
Object.assign(globalThis, { __zod_globalConfig: settings });

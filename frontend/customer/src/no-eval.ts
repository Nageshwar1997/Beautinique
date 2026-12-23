import { config } from 'zod';

// The CSP has no 'unsafe-eval' (SR-005). Unless jitless is set, zod tries Function('') as it makes
// each object schema, and the browser reports that try as a CSP violation. The contracts make their
// schemas as they load, so this is the first import of `data.ts`, the one chunk that has them.
config({ jitless: true });

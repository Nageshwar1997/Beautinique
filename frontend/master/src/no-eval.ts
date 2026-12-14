import { config } from 'zod';

// The CSP has no 'unsafe-eval' (SR-005). Unless jitless is set, zod tries Function('') as it makes
// each object schema, and the browser reports that try as a CSP violation. A package makes its
// schemas as it loads, so this is the first import of main.tsx: it runs before any of them.
config({ jitless: true });

// The one part of the logs service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { null as nullOf } from 'zod';

import { requestLineSchema } from './line.ts';

export { LINE_KINDS, requestLineSchema, type LineKind, type RequestLine } from './line.ts';

/** The gateway gives every request's line here (docs/ARCHITECTURE.md §2.2: logs has no events). */
export const logsFacade = defineFacade('logs', {
  append: { input: requestLineSchema, output: nullOf() },
});

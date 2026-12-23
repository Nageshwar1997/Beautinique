// Alone in its file: the wake call reads it in the first load of an app, before the transport and
// its axios are there (D-542 rule 1).

/** How long a call may take when it does not say (docs/RULES.md RT-47). */
export const DEFAULT_TIMEOUT_MS = 15_000;

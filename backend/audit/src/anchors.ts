// The anchors of the chain's days on the logs cluster (SR-100 rule 1, D-486 rule 8), by logs' facade.
import type { FacadeClient } from '@beautinique/backend-server-kit';
import { ANCHORS_MAX, type logsFacade } from '@beautinique/service-logs/facade';

import type { AnchorStore, DayAnchor } from './chain.ts';
import { addDays } from './days.ts';

type LogsClient = Pick<
  FacadeClient<(typeof logsFacade)['methods']>,
  'anchorAuditDay' | 'auditAnchors'
>;

/** The anchor store of logs' facade: a range longer than one answer is read in pages. */
export function logsAnchors(logs: LogsClient, requestId: () => string): AnchorStore {
  const call = () => ({ actor: undefined, requestId: requestId() });
  return {
    async put(anchor) {
      await logs.anchorAuditDay(anchor, call());
    },
    async range(from, to) {
      const all: DayAnchor[] = [];
      let start = from;
      for (;;) {
        const page = await logs.auditAnchors({ from: start, to }, call());
        all.push(...page);
        const last = page.at(-1);
        if (page.length < ANCHORS_MAX || last === undefined) return all;
        start = addDays(last.day, 1);
      }
    },
  };
}

// The audit chain of a restored backup (docs/OPERATIONS.md §6 rule 7, SR-100, D-543): audit's own
// check, on every day it still has, against the anchors in the restored logs.
import type { Db } from 'mongodb';

import { AUDIT_DAYS } from '../../../../backend/audit/src/collections.ts';
import {
  CHECK_EVERY_DAYS,
  createChain,
  type ChainProblem,
  type DayAnchor,
} from '../../../../backend/audit/src/chain.ts';
import { addDays, dayOf } from '../../../../backend/audit/src/days.ts';
import { AUDIT_ANCHORS } from '../../../../backend/logs/src/collections.ts';

// The oldest day that is recounted from its entries is the one whose TTL has not come yet. Entries go
// on expiring while the backup reads, so near midnight in India that day is left to its chunk.
const READ_SPARE_MS = 60 * 60_000;

export interface ChainCheck {
  days: number;
  problems: ChainProblem[];
}

/**
 * Checks the chain as it was at `readAt`, when audit's part of the backup was read: by today's clock
 * an old backup's entries would all be past their TTL. Logs is read after audit, so a day that was
 * closed in between has only its anchor: that one is not a loss. Nor is a day that was not closed
 * yet: the chain in the backup ends with its last closed one.
 */
export async function checkAuditChain(audit: Db, logs: Db, readAt: Date): Promise<ChainCheck> {
  const anchorsOf = logs.collection<DayAnchor & { anchoredAt: Date }>(AUDIT_ANCHORS);
  const days = await audit.collection<{ day: string }>(AUDIT_DAYS).distinct('day');
  const known = new Set(days);
  const last = days.sort().at(-1) ?? '';
  const chain = createChain({
    db: audit,
    clock: { now: () => new Date(readAt.getTime() + READ_SPARE_MS) },
    anchors: {
      put: () => Promise.reject(new Error('A check puts no anchor.')),
      async range(from, to) {
        const found = await anchorsOf
          .find({ day: { $gte: from, $lte: to } })
          .sort({ day: 1 })
          .toArray();
        return found.filter(({ day, anchoredAt }) => known.has(day) || anchoredAt <= readAt);
      },
    },
    alert: () => Promise.resolve(),
    logger: { error: () => undefined },
  });
  // The daily job checks each older day once in CHECK_EVERY_DAYS: that many days in a row are all.
  const problems = new Map<string, ChainProblem>();
  const today = dayOf(readAt);
  for (let ahead = 0; ahead < CHECK_EVERY_DAYS; ahead += 1) {
    for (const problem of await chain.verify(addDays(today, ahead))) {
      if (problem.what === 'missing' && problem.day > last) continue;
      problems.set(`${problem.day} ${problem.what}`, problem);
    }
  }
  return { days: known.size, problems: [...problems.values()] };
}

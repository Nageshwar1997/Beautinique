// The last hash of each closed day of the audit chain, kept here too, outside the audit cluster
// (SR-100 rule 1, D-486 rule 8): a chain rewritten on the audit cluster no longer matches it.
import { isDuplicateKey } from '@beautinique/backend-mongo';
import { conflict } from '@beautinique/backend-server-kit';
import type { Db } from 'mongodb';

import { AUDIT_ANCHORS } from './collections.ts';
import { ANCHORS_MAX, type AuditAnchor, type AuditAnchorRange } from './facade.ts';

interface StoredAnchor extends AuditAnchor {
  anchoredAt: Date;
}

export interface AuditAnchors {
  /** Keeps a day's anchor; the same day again with the same hash and count is the same anchor. */
  anchor(anchor: AuditAnchor, at: Date): Promise<void>;
  /** The anchors from `from` to `to` (IST days), the oldest first. */
  range(range: AuditAnchorRange): Promise<AuditAnchor[]>;
}

export function createAuditAnchors(db: Db): AuditAnchors {
  const anchors = db.collection<StoredAnchor>(AUDIT_ANCHORS);
  return {
    async anchor(anchor, at) {
      try {
        await anchors.insertOne({ ...anchor, anchoredAt: at });
      } catch (thrown) {
        if (!isDuplicateKey(thrown)) throw thrown;
        const kept = await anchors.findOne({ day: anchor.day });
        // A day is anchored once: another hash for it is a chain that changed after its close.
        if (kept?.hash !== anchor.hash || kept.count !== anchor.count) throw conflict();
      }
    },
    async range({ from, to }) {
      const found = await anchors
        .find(
          { day: { $gte: from, $lte: to } },
          { projection: { _id: 0, day: 1, hash: 1, count: 1 } },
        )
        .sort({ day: 1 })
        .limit(ANCHORS_MAX)
        .toArray();
      return found.map(({ day, hash, count }) => ({ day, hash, count }));
    },
  };
}

// What logs keeps for the owner's ops page (D-508): the server's wakes and the day of the last
// backup. Logs only adds records (SR-100), so each is a record of its own and the page joins them.
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import {
  WAKES_MAX,
  WAKES_WINDOW_HOURS,
  type opsRecordsSchema,
} from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';
import type { output } from 'zod';

import { OPS_BACKUPS, OPS_WAKES } from './collections.ts';
import type { WakeRecord } from './facade.ts';

type OpsRecords = output<typeof opsRecordsSchema>;

interface StoredWake {
  wakeId: string;
  kind: WakeRecord['kind'];
  at: Date;
  version: string;
}

interface StoredBackup {
  day: string;
  note: string;
  recordedAt: Date;
}

const HOUR_MS = 60 * 60_000;

export interface OpsRecordsStore {
  recordWake(wake: WakeRecord): Promise<void>;
  recordBackup(backup: { day: string; note: string }, at: Date): Promise<void>;
  /** The wakes that began in the last day, the newest first, and the last backup written. */
  read(now: Date): Promise<OpsRecords>;
}

export function createOpsRecords(db: Db): OpsRecordsStore {
  const wakes = db.collection<StoredWake>(OPS_WAKES);
  const backups = db.collection<StoredBackup>(OPS_BACKUPS);
  const opts = { maxTimeMS: QUERY_MAX_TIME_MS };
  return {
    async recordWake({ wakeId, kind, at, version }) {
      await wakes.insertOne({ wakeId, kind, at: new Date(at), version }, opts);
    },
    async recordBackup({ day, note }, at) {
      await backups.insertOne({ day, note, recordedAt: at }, opts);
    },
    async read(now) {
      const since = new Date(now.getTime() - WAKES_WINDOW_HOURS * HOUR_MS);
      const [found, last] = await Promise.all([
        wakes
          .find(
            { at: { $gte: since } },
            { ...opts, sort: { at: -1 }, projection: { _id: 0 }, limit: WAKES_MAX * 2 },
          )
          .toArray(),
        backups.findOne({}, { ...opts, sort: { recordedAt: -1 }, projection: { _id: 0 } }),
      ]);
      // Each wake once, by its start; a pass whose start is older than the day is not shown.
      const swept = new Map<string, Date>();
      for (const record of found) {
        if (record.kind === 'swept' && !swept.has(record.wakeId)) {
          swept.set(record.wakeId, record.at);
        }
      }
      const shown = new Set<string>();
      const list: OpsRecords['wakes'] = [];
      for (const record of found) {
        if (record.kind !== 'booted' || shown.has(record.wakeId)) continue;
        shown.add(record.wakeId);
        list.push({
          bootedAt: record.at.toISOString(),
          sweptAt: swept.get(record.wakeId)?.toISOString() ?? null,
          version: record.version,
        });
        if (list.length === WAKES_MAX) break;
      }
      return {
        wakes: list,
        backup:
          last === null
            ? null
            : { day: last.day, note: last.note, recordedAt: last.recordedAt.toISOString() },
      };
    },
  };
}

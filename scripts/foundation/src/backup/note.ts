// What the owner writes on Master's Ops page after a backup (docs/OPERATIONS.md §6 rule 3, D-543):
// the day in IST and a note with the manifest's hash. The page keeps it away from this laptop, so a
// backup changed here, or one made by someone else with the public key, can be told from this one.
import { istDay } from '../../../../packages/shared/clock/src/index.ts';
import { BACKUP_NOTE_MAX } from '../../../../packages/shared/contracts/src/services/gateway.ts';
import type { BackupManifest } from './files.ts';

export interface OpsNote {
  day: string;
  note: string;
}

export function opsNoteOf(manifest: BackupManifest, manifestHash: string): OpsNote {
  const documents = manifest.clusters
    .flatMap(({ collections }) => collections)
    .reduce((sum, { count }) => sum + count, 0);
  const note = `${String(manifest.clusters.length)} clusters, ${String(documents)} docs, manifest ${manifestHash}`;
  return { day: istDay(new Date(manifest.startedAt)), note: note.slice(0, BACKUP_NOTE_MAX) };
}

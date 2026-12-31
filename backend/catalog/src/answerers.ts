import { timeOf } from '@beautinique/backend-mongo';
import type { Actor } from '@beautinique/backend-server-kit';
import type { ClientSession, Db } from 'mongodb';

import type { IdentityClient } from './applications.ts';
import type { Ask } from './audit-entry.ts';
import { relatedToSeller } from './errors.ts';
import { APPLICATIONS, type ApplicationDecision, type ApplicationRecord } from './records.ts';

/**
 * Whether a person applied to sell, from any account of theirs (D-553 rule 11): once it was sent, an
 * application counts whatever became of it, and an approved one is their store.
 */
export async function appliedToSell(
  db: Db,
  { personId }: Pick<Actor, 'personId'>,
  session?: ClientSession,
): Promise<boolean> {
  const sent = await db
    .collection<ApplicationRecord>(APPLICATIONS)
    .findOne(
      { personId, firstSentAt: { $exists: true } },
      { projection: { _id: 1 }, ...timeOf(session) },
    );
  return sent !== null;
}

/** Whether the asker is of a store's own people, now or not long ago (D-554 rule 11). */
export type WorksInStore = (ask: Pick<Ask, 'actor' | 'requestId'>) => Promise<boolean>;

/** Identity knows them, by the person: any account of theirs. */
export const createWorksInStore =
  (identity: Pick<IdentityClient, 'isStoreStaff'>): WorksInStore =>
  ({ actor, requestId }) =>
    identity.isStoreStaff({ personId: actor.personId }, { actor, requestId });

/**
 * No answer to any seller by one who works for one: a 403 with the reason. Asked before the
 * transaction of the answer, which waits for no other service.
 */
export async function assertNoStoreStaff(worksInStore: WorksInStore, ask: Ask): Promise<void> {
  if (await worksInStore(ask)) throw relatedToSeller();
}

/** No answer to any seller by one who applied to sell: a 403 with the reason, which audit has. */
export async function assertMayAnswer(
  db: Db,
  actor: Pick<Actor, 'personId'>,
  session: ClientSession,
): Promise<void> {
  if (await appliedToSell(db, actor, session)) throw relatedToSeller();
}

/** Whether the asker gave this answer (SR-038): from this account, or from another of theirs. */
export const gaveAnswer = (
  { accountId, personId }: Pick<Actor, 'accountId' | 'personId'>,
  decision: Pick<ApplicationDecision, 'by' | 'byPerson'> | null,
): boolean => decision?.by === accountId || decision?.byPerson === personId;

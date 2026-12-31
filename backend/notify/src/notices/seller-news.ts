import { onEvent, type EventHandler } from '@beautinique/backend-events';
import { istDay } from '@beautinique/shared-clock';
import {
  sellerAppealKeptEvent,
  sellerStatusChangedEvent,
  storeRoleEndingEvent,
  storeStateAnsweredEvent,
  storeStateOpenedEvent,
} from '@beautinique/shared-contracts';

import type { Inbox } from '../inbox/inbox.ts';
import type { Notices } from './notices.ts';

/**
 * A seller's own news. From catalog (D-553 rules 8 and 10): the answer to the application, to its
 * appeal and to the GSTIN of a new state, in the app at once and by email in the day; that a state
 * can be added, in the app alone. From identity, in the app alone too: a role that the Account Owner
 * gave ends soon (D-554 rule 8), of which its person has an email of their own.
 */
export function sellerNewsHandlers({
  notices,
  inbox,
}: {
  notices: Pick<Notices, 'add'>;
  inbox: Pick<Inbox, 'addForAccount'>;
}): EventHandler[] {
  const dayOf = (occurredAt: string) => istDay(new Date(occurredAt));
  return [
    onEvent(sellerStatusChangedEvent, async ({ data, occurredAt }, { session }) => {
      const { accountId, status, sections, byAppeal } = data;
      const day = dayOf(occurredAt);
      // Sending it and taking it back are the person's own acts: no news to them.
      if (status === 'approved') {
        await notices.add(
          {
            accountId,
            template: 'sellerApproved@1',
            params: { day, by: byAppeal ? 'appeal' : 'answer' },
          },
          session,
        );
      } else if (status === 'rejected') {
        await notices.add(
          {
            accountId,
            template: 'sellerSentBack@1',
            params: { day, sections: sections.join(',') },
          },
          session,
        );
      }
    }),
    onEvent(sellerAppealKeptEvent, async ({ data, occurredAt }, { session }) => {
      await notices.add(
        {
          accountId: data.accountId,
          template: 'sellerAppealKept@1',
          params: { day: dayOf(occurredAt) },
        },
        session,
      );
    }),
    onEvent(storeStateAnsweredEvent, async ({ data, occurredAt }, { session }) => {
      await notices.add(
        {
          accountId: data.accountId,
          template: 'storeStateAnswered@1',
          params: {
            day: dayOf(occurredAt),
            state: data.stateName,
            answer: data.approved ? 'approved' : 'sentBack',
          },
        },
        session,
      );
    }),
    onEvent(storeStateOpenedEvent, async ({ data }, { session }) => {
      await inbox.addForAccount(
        {
          accountId: data.accountId,
          app: 'seller',
          template: 'storeStateOpened@1',
          params: { state: data.stateName },
        },
        { session },
      );
    }),
    onEvent(storeRoleEndingEvent, async ({ data }, { session }) => {
      await inbox.addForAccount(
        {
          accountId: data.ownerId,
          app: 'seller',
          template: 'storeRoleEnding@1',
          params: { role: data.role, lastDay: data.lastDay },
        },
        { session },
      );
    }),
  ];
}

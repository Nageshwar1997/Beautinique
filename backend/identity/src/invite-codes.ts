import { hashToken, randomToken } from '@beautinique/backend-crypto';
import { istDay, type Clock } from '@beautinique/shared-clock';
import { INVITE_HOURS, type App } from '@beautinique/shared-contracts';
import type { Collection, ObjectId } from 'mongodb';

import type { NotifyClient } from './authenticator-flows.ts';
import { INVITE_ATTEMPTS } from './invite-records.ts';

// The code of an invite (SR-025), whoever sent it: the platform's staff (./invites.ts) and a store's
// own (./store-staff.ts) have one kind of code, one end and one way to the inbox.

/** A code is 32 random bytes, like a setup token's: 43 base64url characters. */
const CODE_BYTES = 32;
const HOUR_MS = 3_600_000;

/** What every invite has of its code, whatever role it is to. */
export interface InviteCode {
  _id: ObjectId;
  codeHash: string;
  emailNorm: string;
  lastDay: string;
  pendingSecret: string | null;
  attempts: number;
  sentAt: Date | null;
  expiresAt: Date;
}

/** Whether an invite's code opens nothing now: it is sent again, or its role would be over already. */
export const hasEnded = (
  invite: Pick<InviteCode, 'expiresAt' | 'attempts' | 'lastDay'>,
  now: Date,
): boolean =>
  invite.expiresAt <= now ||
  invite.attempts >= INVITE_ATTEMPTS ||
  // Its role would be over before it began.
  invite.lastDay < istDay(now);

/** The invite of a code that still works, as a query. */
export const liveInvite = (codeHash: string, now: Date) => ({
  codeHash,
  expiresAt: { $gt: now },
  attempts: { $lt: INVITE_ATTEMPTS },
  lastDay: { $gte: istDay(now) },
});

/** A new code, and the fields of its invite: the code itself is only for the email. */
export function newInviteCode(now: Date) {
  const code = randomToken(CODE_BYTES);
  return {
    code,
    fields: {
      codeHash: hashToken(code),
      pendingSecret: null,
      attempts: 0,
      sentAt: null,
      expiresAt: new Date(now.getTime() + INVITE_HOURS * HOUR_MS),
    },
  };
}

/**
 * Sends an invite's code once the invite is written: one that does not go leaves an invite that says
 * so, to be sent again, and never a code that is in no invite.
 */
export async function sendInviteCode<T extends InviteCode>(
  deps: {
    clock: Clock;
    notify: Pick<NotifyClient, 'sendCode'>;
    onNotSent: (requestId: string, error: unknown) => void;
  },
  from: Collection<T>,
  invite: T,
  { app, code, requestId }: { app: App; code: string; requestId: string },
): Promise<T> {
  const { clock, notify, onNotSent } = deps;
  try {
    await notify.sendCode(
      {
        to: invite.emailNorm,
        app,
        purpose: 'invite',
        code,
        validMinutes: INVITE_HOURS * 60,
        requestedAt: clock.now().toISOString(),
      },
      { actor: undefined, requestId },
    );
  } catch (error) {
    onNotSent(requestId, error);
    return invite;
  }
  const sentAt = clock.now();
  const sent = { sentAt } as Partial<T>;
  await (from as unknown as Collection<InviteCode>).updateOne(
    { _id: invite._id, codeHash: invite.codeHash },
    { $set: { sentAt } },
  );
  return { ...invite, ...sent };
}

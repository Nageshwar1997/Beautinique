import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { internalError, serviceUnavailable } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { ObjectId, type Db } from 'mongodb';

import { codeTemplate, type CodeParams } from '../templates/code.ts';
import type { NotifyLogger } from '../logger.ts';
import { APP_NAMES } from '../templates/template.ts';
import { LINE_RANK, istDayStart, nextIstDay, type DayCaps, type EmailCaps } from './caps.ts';
import { EMAIL_JOBS, type EmailRecord } from './records.ts';
import { EmailNotSent, type EmailTransport } from './transport.ts';

/** How long identity is told to wait after the provider turned a code's email back for now. */
export const CODE_RETRY_AFTER_SECONDS = 30;

const DAY_MS = 24 * 60 * 60_000;

export interface CodeEmailsOptions {
  db: Db;
  clock: Clock;
  caps: DayCaps;
  capsNow: () => EmailCaps;
  transport: EmailTransport;
  keepDays: number;
  logger: NotifyLogger;
  onWarn: (day: string) => void;
}

/** A code's email, as identity asks for it. */
export interface CodeEmail extends CodeParams {
  to: string;
}

/**
 * A code's email (SR-015, docs/ARCHITECTURE.md §2.3, D-482): sent in identity's call, on the codes'
 * line. The code lives only in this call: never in the database, a queue or a log. A provider that
 * turns it back for now gives identity a 503 at once (no try again in the request), and identity
 * says to ask again. The record that stays has no code and no address.
 */
export function createCodeEmails(options: CodeEmailsOptions) {
  const { db, clock, caps, capsNow, transport, keepDays, logger, onWarn } = options;
  const records = db.collection<EmailRecord>(EMAIL_JOBS);

  async function record(
    email: CodeEmail,
    at: Date,
    sendDay: string,
    outcome: Pick<EmailRecord, 'status' | 'providerMessageId' | 'failure' | 'sentAt'>,
  ): Promise<void> {
    const entry: EmailRecord = {
      _id: new ObjectId(),
      kind: 'direct',
      line: 'otp',
      rank: LINE_RANK.otp,
      template: codeTemplate.id,
      app: email.app,
      purpose: email.purpose,
      sendDay,
      tries: 0,
      createdAt: at,
      updatedAt: clock.now(),
      expireAt: new Date(at.getTime() + keepDays * DAY_MS),
      ...outcome,
    };
    try {
      await records.insertOne(entry, { maxTimeMS: QUERY_MAX_TIME_MS });
    } catch (error) {
      // The email went or did not: the answer stays the same; only its record is missing.
      logger.error(
        { err: error, purpose: email.purpose },
        "A code email's record was not written.",
      );
    }
  }

  return {
    async send(email: CodeEmail): Promise<void> {
      const now = clock.now();
      const place = await caps.reserve('otp', now, capsNow());
      if (!place.reserved) {
        const wait = Math.ceil(
          (istDayStart(nextIstDay(place.day)).getTime() - now.getTime()) / 1000,
        );
        logger.error(
          { day: place.day },
          "The day's emails are all used: a code's email did not go.",
        );
        throw serviceUnavailable(Math.max(1, wait));
      }
      if (place.warn) onWarn(place.day);
      const content = codeTemplate.render(email);
      try {
        const sent = await transport.send({
          to: email.to,
          fromName: APP_NAMES[email.app],
          ...content,
          tags: [codeTemplate.id],
        });
        await record(email, now, place.day, {
          status: 'sent',
          providerMessageId: sent.messageId,
          sentAt: clock.now(),
        });
      } catch (thrown) {
        if (!(thrown instanceof EmailNotSent)) throw thrown;
        if (thrown.refused) await caps.release('otp', place.day);
        await record(email, now, place.day, { status: 'failed', failure: thrown.reason });
        logger.warn(
          { reason: thrown.reason, status: thrown.status, purpose: email.purpose },
          "A code's email did not go.",
        );
        if (thrown.reason === 'refused') throw internalError();
        throw serviceUnavailable(CODE_RETRY_AFTER_SECONDS);
      }
    },
  };
}

export type CodeEmails = ReturnType<typeof createCodeEmails>;

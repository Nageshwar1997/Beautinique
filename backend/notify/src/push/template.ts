// The push of a person's own news (D-195, SR-074): a push is read on a locked screen, so it says only
// that there is news and where, and every one passes the same checks before it goes.
import type { PushMessage } from './transport.ts';

export const PUSH_TITLE_MAX = 60;
export const PUSH_BODY_MAX = 120;
/** The whole payload as JSON: far below the push services' 4,096 bytes. */
export const PUSH_PAYLOAD_MAX_BYTES = 512;

const LINE_BREAK = /[\r\n]/;
const LINK = /:\/\/|www\./i;
// An amount is never in a push (D-195), whatever the way it is written.
const AMOUNT = /₹|\bRs\b|\bINR\b|\d+\.\d{2}\b/i;

export interface PushText {
  title: string;
  body: string;
  /** Pushes of one tag replace each other on the screen. */
  tag: string;
}

/** A person's push from its words, or an error that names the rule it breaks: a mistake of the code. */
export function personPush(
  { title, body, tag }: PushText,
  how: Pick<PushMessage, 'ttlSeconds' | 'urgency'>,
): PushMessage {
  const refuse = (why: string) => new RangeError(`The push ${tag} ${why}.`);
  if (title === '' || title.length > PUSH_TITLE_MAX) {
    throw refuse(`needs a title of 1 to ${String(PUSH_TITLE_MAX)} characters`);
  }
  if (body === '' || body.length > PUSH_BODY_MAX) {
    throw refuse(`needs a body of 1 to ${String(PUSH_BODY_MAX)} characters`);
  }
  for (const text of [title, body]) {
    if (LINE_BREAK.test(text)) throw refuse('has a line break');
    if (LINK.test(text)) throw refuse('has a link');
    if (AMOUNT.test(text)) throw refuse('has an amount (D-195)');
  }
  const payload = { title, body, tag };
  if (Buffer.byteLength(JSON.stringify(payload)) > PUSH_PAYLOAD_MAX_BYTES) {
    throw refuse(`is more than ${String(PUSH_PAYLOAD_MAX_BYTES)} bytes`);
  }
  return { payload, ...how };
}

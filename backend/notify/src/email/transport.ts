import type { EmailTransportName } from '../config.ts';

/** One email as it leaves: to one address, from the app's name, with the template's id as a tag. */
export interface OutgoingEmail {
  readonly to: string;
  /** The sender's name: the app's (SR-012). The address is the service's sender. */
  readonly fromName: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /** Like `code@1`: no personal data. */
  readonly tags: readonly string[];
}

/** What the provider gave back for an email it took. */
export interface SentEmail {
  readonly messageId: string;
}

export interface EmailTransport {
  readonly name: EmailTransportName;
  /** Sends one email, or throws `EmailNotSent`. */
  send(email: OutgoingEmail): Promise<SentEmail>;
}

/**
 * Why an email did not go: `rateLimited` (429), `noCredit` (the provider's own day limit or
 * credit, 402), `refused` (any other 4xx: the request is wrong), `unavailable` (5xx, a timeout, or
 * no connection).
 */
export type NotSentReason = 'rateLimited' | 'noCredit' | 'refused' | 'unavailable';

/** An email that did not go, with what the caller may do about it. The message holds no address or code. */
export class EmailNotSent extends Error {
  readonly reason: NotSentReason;
  readonly status: number | undefined;
  /** The provider said yes and its answer could not be read: the email has most likely gone. */
  readonly unread: boolean;
  constructor(reason: NotSentReason, status: number | undefined, message: string, unread = false) {
    super(message);
    this.name = 'EmailNotSent';
    this.reason = reason;
    this.status = status;
    this.unread = unread;
  }
  /** Whether a later try may go: a rate limit or an outage, not a wrong request. */
  get retryable(): boolean {
    return this.reason === 'rateLimited' || this.reason === 'unavailable';
  }
  /**
   * Whether the provider is away for now (a rate limit, a 5xx, no answer), so the email may wait for
   * as long as it is worth sending. A yes that could not be read is no outage: each try of it is
   * most likely one more email.
   */
  get away(): boolean {
    return this.retryable && !this.unread;
  }
  /**
   * Whether the provider surely did not take it (a 4xx), so it did not count with it either. A 5xx
   * or a timeout may have gone, so its place in the day's cap stays taken (D-482).
   */
  get refused(): boolean {
    return this.reason !== 'unavailable';
  }
}

/** The reason of an HTTP answer that is not a success. */
export function reasonOf(status: number): NotSentReason {
  if (status === 429) return 'rateLimited';
  if (status === 402) return 'noCredit';
  if (status >= 400 && status < 500) return 'refused';
  return 'unavailable';
}

/** How long a provider has to answer one email. */
export const SEND_TIMEOUT_MS = 10_000;

export type Fetch = typeof globalThis.fetch;

/** POSTs JSON to a fixed URL (SR-072: no redirect is followed) and gives the parsed answer. */
export async function postJson(
  fetchJson: Fetch,
  url: string,
  headers: Readonly<Record<string, string>>,
  body: unknown,
  provider: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchJson(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch {
    throw new EmailNotSent('unavailable', undefined, `${provider} did not answer.`);
  }
  if (!response.ok) {
    // The body may echo the request: it is not read, so no address reaches a log.
    await response.body?.cancel().catch(() => undefined);
    throw new EmailNotSent(
      reasonOf(response.status),
      response.status,
      `${provider} answered ${String(response.status)}.`,
    );
  }
  try {
    return await response.json();
  } catch {
    throw new EmailNotSent(
      'unavailable',
      response.status,
      `${provider} gave an answer that is not JSON.`,
      true,
    );
  }
}

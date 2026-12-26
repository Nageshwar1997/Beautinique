import { randomUUID } from 'node:crypto';

import type { OpsAlert } from '@beautinique/backend-events';
import type { FacadeResolver } from '@beautinique/backend-server-kit';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { SERVICES, type Service } from '@beautinique/shared-contracts';

/** How the process's ops alerts are raised, and put right, once notify has started (D-483). */
export type RaiseOps = (alert: OpsAlert) => Promise<void>;

const SERVICE_NAMES: ReadonlySet<string> = new Set(SERVICES);
// What notify's `raiseAlert` takes: a key of 120 characters, 8 details of 200 (D-483).
const KEY_MAX = 120;
const DETAILS_MAX = 8;
const DETAIL_MAX = 200;
const NOT_IN_KEY = /[^A-Za-z0-9._:-]/g;

/** The service of an ops alert: the first part of its subscriber or job (`catalog.reviews`: catalog). */
function serviceOf(name: string): Service {
  const head = name.split('.', 1)[0] ?? '';
  return SERVICE_NAMES.has(head) ? (head as Service) : 'gateway';
}

/**
 * What tells two ops alerts of one kind apart (the fingerprint's key, D-483): a dead letter's
 * subscriber and event type, a failed job's name, a failed timer's kind. The record and the event
 * stay details, so every dead letter of one subscriber and type counts on one item within the hour.
 */
function keyOf({ kind, details }: OpsAlert): string {
  const parts =
    kind === 'events.deadLetter'
      ? [details['subscriber'], details['type']]
      : [kind === 'events.jobFailed' ? details['job'] : details['kind']];
  return parts
    .map((part) => String(part ?? '-'))
    .join(':')
    .replace(NOT_IN_KEY, '-')
    .slice(0, KEY_MAX);
}

/** An ops alert of the events package as notify's `raiseAlert` takes it: its ids, cut to size. */
export function raiseInputOf(alert: OpsAlert) {
  const details = Object.entries(alert.details)
    .slice(0, DETAILS_MAX)
    .map(([name, value]) => [name, typeof value === 'string' ? value.slice(0, DETAIL_MAX) : value]);
  return {
    kind: alert.kind,
    service: serviceOf(alert.service),
    key: keyOf(alert),
    details: Object.fromEntries(details) as Readonly<Record<string, string | number>>,
  };
}

/**
 * The ops alerts of the queues and the tickers to notify's `raiseAlert` (D-482 rule 5, D-483), and
 * one that is over to its `resolveAlert`, by the same key: a function call in the bundle, signed
 * HTTP to notify's process in split mode. No actor: the process raises it, not a person.
 */
export function notifyRaise(facades: FacadeResolver): RaiseOps {
  const notify = facades(notifyFacade);
  return async (alert) => {
    const call = { actor: undefined, requestId: `alert-${randomUUID()}` };
    const { details, ...who } = raiseInputOf(alert);
    await (alert.over === true
      ? notify.resolveAlert(who, call)
      : notify.raiseAlert({ ...who, details }, call));
  };
}

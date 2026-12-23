// The smoke of a restored backup (docs/OPERATIONS.md §6 rule 7, D-543): the gateway, built from this
// checkout and started as Render starts it, works on the restored data. `/ready` says each restored
// database is ok, and the public pincode check gives what the restored location master has.
import type { Db } from 'mongodb';

import { PINCODES, type PincodeRecord } from '../../../../backend/logistics/src/places.ts';
import { CookieJar, send, waitForBoot, type GatewayTarget } from '../memory-load.ts';
import { BackupError } from './files.ts';

/** The app the smoke calls as: the pincode check is the Customer app's. */
export const SMOKE_APP = 'customer';
/** An address that is no app's of live's. */
export const SMOKE_ORIGIN = 'https://customer.restore.invalid';
/** Asked when the backup has no location master: the answer is then `unknown`. */
const ANY_PINCODE = '110001';

/** What the pincode check must answer: the states of a pincode, by LGD code; none is `unknown`. */
export interface ExpectedPincode {
  pincode: string;
  states: number[];
}

export async function expectedPincodeOf(logistics: Db): Promise<ExpectedPincode> {
  const found = await logistics
    .collection<PincodeRecord>(PINCODES)
    .findOne({ retired: false }, { sort: { _id: 1 }, projection: { states: 1 } });
  return found === null
    ? { pincode: ANY_PINCODE, states: [] }
    : { pincode: found._id, states: found.states };
}

const sorted = (codes: readonly number[]): string => [...codes].sort((a, b) => a - b).join(', ');

/** What is wrong with the answer of `/ready`: every restored service's database is there and ok. */
export function readyProblems(text: string, services: readonly string[]): string[] {
  const { parts = {} } = JSON.parse(text) as { parts?: Record<string, string> };
  return services
    .filter((service) => parts[`mongo:${service}`] !== 'ok')
    .map((service) => `/ready: mongo:${service} is ${parts[`mongo:${service}`] ?? 'not there'}`);
}

/** What is wrong with the pincode check's answer. */
export function pincodeProblems(text: string, expected: ExpectedPincode): string[] {
  const answer = JSON.parse(text) as { status?: string; states?: { state?: { code?: number } }[] };
  const status = expected.states.length === 0 ? 'unknown' : 'known';
  const states = (answer.states ?? []).map(({ state }) => state?.code ?? 0);
  if (answer.status === status && sorted(states) === sorted(expected.states)) return [];
  return [
    `The pincode check says ${answer.status ?? 'nothing'} (${sorted(states)}), the restored data ${status} (${sorted(expected.states)})`,
  ];
}

/** Waits for the gateway, then makes both checks; anything wrong is a `BackupError`. */
export async function smoke(
  target: GatewayTarget,
  { services, pincode }: { services: readonly string[]; pincode: ExpectedPincode },
): Promise<void> {
  await waitForBoot(target);
  const jar = new CookieJar();
  const ready = await send(target, jar, { method: 'GET', path: '/ready', kind: 'read' });
  const check = await send(target, jar, {
    method: 'GET',
    path: `/api/v1/logistics/pincodes/${pincode.pincode}`,
    kind: 'read',
  });
  const problems =
    ready.status === 200
      ? readyProblems(ready.text ?? '{}', services)
      : [`/ready gave ${String(ready.status)}`];
  if (check.status === 200) problems.push(...pincodeProblems(check.text ?? '{}', pincode));
  else problems.push(`The pincode check gave ${String(check.status)}`);
  if (problems.length > 0) throw new BackupError(problems.join('\n'));
}

import type { OpsAlert } from '@beautinique/backend-events';
import { createFacadeClient, type FacadeResolver } from '@beautinique/backend-server-kit';
import { raiseAlertSchema, resolveAlertSchema } from '@beautinique/service-notify/facade';
import { describe, expect, test } from 'vitest';

import { notifyRaise, raiseInputOf } from '../src/alerts.ts';

const deadLetter: OpsAlert = {
  kind: 'events.deadLetter',
  severity: 2,
  service: 'catalog.reviews',
  message: 'catalog.reviews could not take commerce.order.delivered after 8 tries.',
  details: {
    eventId: '6750a1b2c3d4e5f6a7b8c9d0',
    type: 'commerce.order.delivered',
    subscriber: 'catalog.reviews',
  },
};

describe("the process's ops alerts to notify's raiseAlert (D-482 rule 5, D-483)", () => {
  test('a dead letter: its service from the subscriber, its key the subscriber and the type, the ids as details', () => {
    const input = raiseInputOf(deadLetter);
    expect(input).toEqual({
      kind: 'events.deadLetter',
      service: 'catalog',
      key: 'catalog.reviews:commerce.order.delivered',
      details: deadLetter.details,
    });
    expect(raiseAlertSchema.safeParse(input).success).toBe(true);
  });

  test("a failed job's key is its name, a failed timer's its kind; every input is one notify takes", () => {
    const job = raiseInputOf({
      kind: 'events.jobFailed',
      severity: 2,
      service: 'notify',
      message: 'The job notify.email.send failed after 5 tries.',
      details: { job: 'notify.email.send', recordId: '6750a1b2c3d4e5f6a7b8c9d0', attempts: 5 },
    });
    expect(job).toMatchObject({ service: 'notify', key: 'notify.email.send' });
    const timer = raiseInputOf({
      kind: 'events.timerFailed',
      severity: 2,
      service: 'notify',
      message: 'The timer notify.alertPush.test failed after 5 tries.',
      details: { kind: 'notify.alertPush.test', ref: '2026-12-02', attempts: 5 },
    });
    expect(timer).toMatchObject({ service: 'notify', key: 'notify.alertPush.test' });
    for (const input of [job, timer]) expect(raiseAlertSchema.safeParse(input).success).toBe(true);
  });

  test('a name of no service is the gateway, and a key is cut to what notify takes', () => {
    const input = raiseInputOf({
      ...deadLetter,
      service: 'nobody',
      details: { ...deadLetter.details, type: `x y/${'z'.repeat(200)}` },
    });
    expect(input.service).toBe('gateway');
    expect(input.key).toMatch(/^[A-Za-z0-9._:-]{1,120}$/);
    expect(raiseAlertSchema.safeParse(input).success).toBe(true);
  });

  test('it calls notify with no actor and a request id of its own', async () => {
    const calls: { method: string; input: unknown; actor: unknown; requestId: string }[] = [];
    const facades: FacadeResolver = (facade) =>
      createFacadeClient(facade, (request) => {
        calls.push({
          method: request.method,
          input: request.input,
          actor: request.call.actor,
          requestId: request.call.requestId,
        });
        return Promise.resolve(null as never);
      });
    await notifyRaise(facades)(deadLetter);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'raiseAlert', actor: undefined });
    expect(calls[0]?.input).toEqual(raiseInputOf(deadLetter));
    expect(calls[0]?.requestId).toMatch(/^alert-[0-9a-f-]{36}$/);
  });

  test('one that is over goes to resolveAlert, with the service and the key that its alert was raised with', async () => {
    const calls: { method: string; input: Record<string, unknown> }[] = [];
    const facades: FacadeResolver = (facade) =>
      createFacadeClient(facade, ({ method, input }) => {
        calls.push({ method, input: input as Record<string, unknown> });
        return Promise.resolve(null as never);
      });
    const raise = notifyRaise(facades);
    // As the events package tells them: the details of an alert that is over only tell it apart.
    const pairs: [OpsAlert, OpsAlert['details']][] = [
      [deadLetter, { type: 'commerce.order.delivered', subscriber: 'catalog.reviews' }],
      [
        {
          kind: 'events.jobFailed',
          severity: 2,
          service: 'notify',
          message: 'failed',
          details: { job: 'notify.email.send', recordId: 'r1', attempts: 5 },
        },
        { job: 'notify.email.send' },
      ],
      [
        {
          kind: 'events.timerFailed',
          severity: 2,
          service: 'identity',
          message: 'failed',
          details: { kind: 'identity.master.ending', ref: '2026-12-02', attempts: 5 },
        },
        { kind: 'identity.master.ending' },
      ],
    ];
    for (const [raised, details] of pairs) {
      calls.length = 0;
      await raise(raised);
      await raise({ ...raised, over: true, message: 'over', details });
      expect(calls.map(({ method }) => method)).toEqual(['raiseAlert', 'resolveAlert']);
      const { kind, service, key } = calls[0]?.input ?? {};
      expect(calls[1]?.input, raised.kind).toEqual({ kind, service, key });
      expect(resolveAlertSchema.safeParse(calls[1]?.input).success).toBe(true);
    }
  });
});

// Master's kill switches (docs/tasks/20-app-master/TASK.md ST-4, SR-009, D-521): each switch lives
// in its owner service, which keeps it and audits its change in one transaction; the gateway joins
// the services, so it alone gives the page every switch, and takes a change to its service.
import { killSwitchesFacadeOf } from '@beautinique/backend-events';
import {
  notFound,
  type FacadeResolver,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import { gatewayRoutes, KILL_SWITCHES, type Service } from '@beautinique/shared-contracts';

import { BROWSER_MAX } from './events.ts';
import { OPS_ANSWER_MS, within, type OpsLogger } from './ops-page.ts';

export interface KillSwitchPageOptions {
  facades: FacadeResolver;
  /** The joined services: only their switches are shown and changed. */
  services: readonly Service[];
  clock: Clock;
  logger: OpsLogger;
  answerMs?: number;
}

/** The routes of the kill switches, on the gateway's own kit. */
export function killSwitchRegistrations(
  kit: ServerKit,
  options: KillSwitchPageOptions,
): Registration[] {
  const { facades, clock, logger, answerMs = OPS_ANSWER_MS } = options;
  const joined = new Set<Service>(options.services);
  const switches = KILL_SWITCHES.filter((killSwitch) => joined.has(killSwitch.service));
  const byKey = new Map(switches.map((killSwitch) => [killSwitch.key as string, killSwitch]));
  // Each owner once, in the order of the list.
  const owners = [...new Set(switches.map((killSwitch) => killSwitch.service))];

  return [
    kit.route(gatewayRoutes.killSwitches, async ({ requestId }) => {
      const call = { actor: undefined, requestId };
      const answers = new Map(
        await Promise.all(
          owners.map((service) =>
            within(
              facades(killSwitchesFacadeOf(service)).killSwitchStates({}, call),
              answerMs,
            ).then(
              (answer) =>
                [service, new Map(answer.switches.map((state) => [state.key, state]))] as const,
              (thrown: unknown) => {
                logger.warn({ err: thrown, service }, 'A service did not give its kill switches.');
                return [service, undefined] as const;
              },
            ),
          ),
        ),
      );
      return {
        at: clock.now().toISOString(),
        switches: switches.map(({ key, service, title, message, description }) => {
          const words = { key, service, title, message, description };
          const state = answers.get(service)?.get(key);
          return state === undefined
            ? { ...words, state: 'not_answering' as const }
            : {
                ...words,
                state: 'answered' as const,
                on: state.on,
                changedAt: state.changedAt,
                changedBy: state.changedBy,
              };
        }),
      };
    }),

    kit.route(gatewayRoutes.setKillSwitch, async (context) => {
      const { actor, grants, requestId, ip, userAgent } = context;
      const killSwitch = byKey.get(context.params.key);
      if (killSwitch === undefined) throw notFound();
      // The kit has let the call in: an actor with a grant of the route's permission.
      const [grant] = grants;
      if (actor === undefined || grant === undefined)
        throw new Error('A switch call with no grant.');
      const result = await facades(killSwitchesFacadeOf(killSwitch.service)).setKillSwitch(
        {
          key: killSwitch.key,
          on: context.body.on,
          actor: {
            accountId: actor.accountId,
            personId: actor.personId,
            role: grant.role,
            app: actor.app,
            sessionId: actor.sessionId,
          },
          requestId,
          ip: ip === null || ip === '' ? null : ip,
          browser: userAgent === null || userAgent === '' ? null : userAgent.slice(0, BROWSER_MAX),
        },
        { actor: undefined, requestId },
      );
      // A flow stopped for every user: the owner hears of it at once (D-521), and turned off, its
      // alert is put right. The switch is changed already, so a notify that does not take it is
      // only a warning.
      if (result.changed) {
        const { on } = result.state;
        const who = {
          kind: 'gateway.killSwitch.on',
          service: 'gateway',
          key: killSwitch.key,
        } as const;
        const call = { actor: undefined, requestId };
        const notify = facades(notifyFacade);
        await (
          on
            ? notify.raiseAlert({ ...who, details: { key: killSwitch.key } }, call)
            : notify.resolveAlert(who, call)
        ).catch((thrown: unknown) => {
          logger.warn(
            { err: thrown, key: killSwitch.key },
            on
              ? 'The kill switch alert was not raised.'
              : 'The kill switch alert was not put right.',
          );
        });
      }
      return result.state;
    }),
  ];
}

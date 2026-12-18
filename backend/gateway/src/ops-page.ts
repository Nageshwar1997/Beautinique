// The owner's ops page (docs/tasks/20-app-master/TASK.md ST-2, D-508): the gateway joins the
// services, so it alone asks each of them for its part, and does the work of the page: a dead letter
// or a failed timer tried again, and the backup's day. Each piece of work is audited first, in the
// call (D-486 rule 5), then done.
import { opsFacadeOf } from '@beautinique/backend-events';
import {
  AppError,
  type FacadeResolver,
  type HandlerContext,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import { auditFacade } from '@beautinique/service-audit/facade';
import { logsFacade } from '@beautinique/service-logs/facade';
import { istDay, type Clock } from '@beautinique/shared-clock';
import {
  auditChanges,
  gatewayAuditActions,
  gatewayErrors,
  gatewayRoutes,
  type AnyRoute,
  type AuditChange,
  type Service,
} from '@beautinique/shared-contracts';

import { BROWSER_MAX } from './events.ts';

/** How long the page waits for one service's part; one that is slower is "Not answering". */
export const OPS_ANSWER_MS = 5_000;

/** A service that does not answer is a warning: the page says so, and the rest of it is shown. */
export interface OpsLogger {
  warn(fields: Readonly<Record<string, unknown>>, message: string): void;
}

export interface OpsPageOptions {
  facades: FacadeResolver;
  /** The joined services that give their part (`ServiceEntry.ops`), in the order of the page. */
  services: readonly Service[];
  clock: Clock;
  logger: OpsLogger;
  answerMs?: number;
}

const nothingToRetry = (): AppError =>
  new AppError({
    status: gatewayErrors.GATEWAY_NOTHING_TO_RETRY,
    code: 'GATEWAY_NOTHING_TO_RETRY',
    message: 'This is no longer stuck: load the page again.',
  });

const backupDayAhead = (): AppError =>
  new AppError({
    status: gatewayErrors.GATEWAY_BACKUP_DAY_AHEAD,
    code: 'GATEWAY_BACKUP_DAY_AHEAD',
    message: 'The backup’s day cannot be after today.',
    details: { issues: [{ path: 'day', message: 'The day cannot be after today.' }] },
  });

/** A call that does not answer in time is one that failed: its own promise is left to end alone. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`No answer in ${String(ms)} ms.`));
    }, ms);
  });
  return Promise.race([promise, late]).finally(() => {
    clearTimeout(timer);
  });
}

type ActionId =
  'gateway.deadLetter.retried' | 'gateway.failedTimer.retried' | 'gateway.backup.recorded';

/** The routes of the ops page, on the gateway's own kit. */
export function opsRegistrations(kit: ServerKit, options: OpsPageOptions): Registration[] {
  const { facades, services, clock, logger, answerMs = OPS_ANSWER_MS } = options;
  const joined = new Set<Service>(services);
  const audit = facades(auditFacade);
  const logs = facades(logsFacade);

  // The entry of a piece of work, written before it (D-486 rule 5): a failure is audit's 503.
  async function audited(
    context: Pick<HandlerContext<AnyRoute>, 'actor' | 'grants' | 'requestId' | 'ip' | 'userAgent'>,
    action: ActionId,
    target: { type: string; id: string },
    changes: AuditChange[],
  ): Promise<void> {
    const { actor, grants, requestId, ip, userAgent } = context;
    // The kit has let the call in: an actor with a grant of the route's permission.
    const [grant] = grants;
    if (actor === undefined || grant === undefined) throw new Error('An ops call with no grant.');
    await audit.recordAction(
      {
        action,
        actor: {
          accountId: actor.accountId,
          personId: actor.personId,
          role: grant.role,
          app: actor.app,
          sessionId: actor.sessionId,
        },
        target,
        scope:
          grant.scope.id === undefined
            ? { type: grant.scope.type }
            : { type: grant.scope.type, id: grant.scope.id },
        changes,
        requestId,
        ip: ip === null || ip === '' ? null : ip,
        browser: userAgent === null || userAgent === '' ? null : userAgent.slice(0, BROWSER_MAX),
        at: clock.now().toISOString(),
      },
      { actor: undefined, requestId },
    );
  }

  const actionOf = (id: ActionId) =>
    gatewayAuditActions.actions.get(id) as NonNullable<
      ReturnType<typeof gatewayAuditActions.actions.get>
    >;

  return [
    kit.route(gatewayRoutes.opsStatus, async ({ requestId }) => {
      const call = { actor: undefined, requestId };
      const [records, ...parts] = await Promise.all([
        within(logs.opsRecords({}, call), answerMs).then(
          (answer) => ({ state: 'answered' as const, ...answer }),
          (thrown: unknown) => {
            logger.warn({ err: thrown, service: 'logs' }, 'Logs did not give the ops records.');
            return { state: 'not_answering' as const };
          },
        ),
        ...services.map((service) =>
          within(facades(opsFacadeOf(service)).opsState({}, call), answerMs).then(
            (ops) => ({ service, state: 'answered' as const, ops }),
            (thrown: unknown) => {
              logger.warn(
                { err: thrown, service },
                'A service did not give its part of the ops page.',
              );
              return { service, state: 'not_answering' as const };
            },
          ),
        ),
      ]);
      return { at: clock.now().toISOString(), records, services: parts };
    }),

    kit.route(gatewayRoutes.retryDeadLetter, async (context) => {
      const { producer, eventId, subscriber } = context.body;
      if (!joined.has(producer)) throw nothingToRetry();
      const action = 'gateway.deadLetter.retried';
      await audited(context, action, { type: 'deadLetter', id: eventId }, [
        { field: 'subscriber', shown: true, before: subscriber, after: subscriber },
        ...auditChanges(actionOf(action), { status: 'dead' }, { status: 'pending' }),
      ]);
      const tried = await facades(opsFacadeOf(producer)).opsRetryDelivery(
        { eventId, subscriber },
        { actor: undefined, requestId: context.requestId },
      );
      if (!tried) throw nothingToRetry();
    }),

    kit.route(gatewayRoutes.retryFailedTimer, async (context) => {
      const { service, kind, ref } = context.body;
      if (!joined.has(service)) throw nothingToRetry();
      const action = 'gateway.failedTimer.retried';
      await audited(context, action, { type: 'timer', id: kind }, [
        { field: 'ref', shown: true, before: ref, after: ref },
        ...auditChanges(actionOf(action), { status: 'failed' }, { status: 'pending' }),
      ]);
      const tried = await facades(opsFacadeOf(service)).opsRetryTimer(
        { kind, ref },
        { actor: undefined, requestId: context.requestId },
      );
      if (!tried) throw nothingToRetry();
    }),

    kit.route(gatewayRoutes.recordBackup, async (context) => {
      const { day, note } = context.body;
      // Days of one form compare as text: a day after today is not a backup yet.
      if (day > istDay(clock.now())) throw backupDayAhead();
      const action = 'gateway.backup.recorded';
      await audited(
        context,
        action,
        { type: 'backup', id: day },
        auditChanges(actionOf(action), null, { day, note }),
      );
      await logs.recordBackup({ day, note }, { actor: undefined, requestId: context.requestId });
    }),
  ];
}

/** The joined services that give their part of the ops page, in the order they are joined. */
export const opsServicesOf = (entries: readonly { service: Service; ops?: boolean }[]): Service[] =>
  entries.filter((entry) => entry.ops === true).map((entry) => entry.service);

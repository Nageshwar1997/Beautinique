import type { Alert, EventsLogger, OpsAlert } from '../inbox.ts';

/**
 * Tells that the trouble of an ops alert is over, unless `left` finds some of it still there (a
 * record, or `null`). The work itself is done by then, so a failure here is only a warning: the
 * alert stays open until the next time.
 */
export async function tellOver(
  { alert, logger }: { alert: Alert; logger: EventsLogger },
  over: Omit<OpsAlert, 'over' | 'severity'>,
  left: () => Promise<unknown>,
): Promise<void> {
  try {
    if ((await left()) !== null) return;
    await alert({ ...over, severity: 2, over: true });
  } catch (thrown) {
    logger.warn(
      { ...over.details, alert: over.kind, err: thrown },
      'An alert that is over could not be put right.',
    );
  }
}

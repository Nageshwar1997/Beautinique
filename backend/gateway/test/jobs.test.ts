import { describe, expect, test } from 'vitest';

import { JOB_QUEUE_PREFIX, loggedAlert, splitJobPrefixOf } from '../src/jobs.ts';
import { memoryLogger } from './utils/http.ts';

describe("the process's job queues (docs/ARCHITECTURE.md §4, D-482)", () => {
  test('the bundle has one prefix; each split-mode process its own, so no heavy job goes to a process without its kind', () => {
    expect(JOB_QUEUE_PREFIX).toBe('bq');
    expect(splitJobPrefixOf('notify')).toBe('bq-notify');
    expect(splitJobPrefixOf('logs')).not.toBe(splitJobPrefixOf('notify'));
  });

  test('before notify has started, or when it does not answer, an ops alert is a line at error level', () => {
    const logger = memoryLogger();
    loggedAlert(logger)({
      kind: 'events.jobFailed',
      severity: 2,
      service: 'notify',
      message: 'The job notify.email.send failed after 5 tries.',
      details: { job: 'notify.email.send', attempts: 5 },
    });
    expect(logger.errors).toEqual([
      {
        fields: {
          alert: 'events.jobFailed',
          service: 'notify',
          severity: 2,
          details: { job: 'notify.email.send', attempts: 5 },
        },
        message: 'The job notify.email.send failed after 5 tries.',
      },
    ]);
  });
});

import type { Service } from '@beautinique/shared-contracts';
import { describe, expect, test } from 'vitest';

import { assertCallGraph, callCycle } from '../src/graph.ts';

const node = (service: Service, calls: Service[] = []) => ({ service, calls });

describe('the graph of sync calls (docs/ARCHITECTURE.md §2.4 rule 9)', () => {
  test('the calls of §2.3 have no cycle', () => {
    const modules = [
      node('commerce', ['payments', 'finance', 'media']),
      node('logistics', ['payments', 'commerce', 'media']),
      node('notify', ['identity', 'logistics']),
      node('identity', ['notify']),
      node('payments'),
      node('finance'),
      node('media'),
    ];
    // identity -> notify -> identity is a cycle; without notify's call back it is not.
    expect(callCycle(modules)).toEqual(['notify', 'identity', 'notify']);
    const fixed = modules.map((module) =>
      module.service === 'notify' ? node('notify', ['logistics']) : module,
    );
    expect(callCycle(fixed)).toBeUndefined();
    expect(() => {
      assertCallGraph(fixed);
    }).not.toThrow();
  });

  test('a cycle is found wherever it starts, and named service by service', () => {
    expect(
      callCycle([
        node('audit'),
        node('catalog', ['media']),
        node('media', ['support']),
        node('support', ['catalog']),
      ]),
    ).toEqual(['catalog', 'media', 'support', 'catalog']);
    expect(callCycle([node('logs', ['logs'])])).toEqual(['logs', 'logs']);
  });

  test('a service reached twice without a cycle is not one', () => {
    expect(
      callCycle([
        node('commerce', ['media', 'payments']),
        node('payments', ['media']),
        node('media'),
      ]),
    ).toBeUndefined();
  });

  test('the boot stops on a cycle, a call to a service not joined, or a service given twice', () => {
    expect(() => {
      assertCallGraph([node('identity', ['notify']), node('notify', ['identity'])]);
    }).toThrow('identity -> notify -> identity');
    expect(() => {
      assertCallGraph([node('identity', ['notify'])]);
    }).toThrow('identity calls the facade of notify, which is not joined.');
    expect(() => {
      assertCallGraph([node('logs'), node('logs')]);
    }).toThrow('A service is given twice');
  });
});

import { createFakeClock } from '@beautinique/shared-clock';
import { CLIENT_ERRORS_PER_PAGE_LOAD, clientErrorBody } from '@beautinique/shared-contracts';
import { describe, expect, it, vi } from 'vitest';
import { strictObject } from 'zod';

import {
  cleanErrorText,
  createErrorReporter,
  routeTemplate,
  type ClientErrorReport,
} from '../src/index.ts';
import {
  EDGE_SECRET_HEADER,
  SECURITY_TXT_FILE,
  gatewayProxy,
  securityTxt,
  securityTxtText,
} from '../src/vite.ts';

const clock = createFakeClock(new Date('2026-12-12T10:00:00.000Z'));
const body = strictObject(clientErrorBody);

type Send = (report: ClientErrorReport) => Promise<unknown>;

function reporterWith(send = vi.fn<Send>(() => Promise.resolve())) {
  const reporter = createErrorReporter({
    send,
    appVersion: '1.0.0',
    route: () => '/staff/:accountId',
    clock,
    pageLoadId: 'page-load-0001',
  });
  return { reporter, send };
}

describe('cleanErrorText (SR-099)', () => {
  it.each([
    ['No account for asha.rao@example.com.', 'No account for <email>.'],
    ['GET https://x.example/a/b?email=a@b.co#top failed', 'GET https://x.example/a/b failed'],
    ['Bearer abc.def-ghi', 'Bearer <token>'],
    ['token eyJhbGciOi.eyJzdWIi.c2ln left', 'token <token> left'],
    ['setup 3fJ9kQ2xLmP8vR4tY7wZ1aB5 used', 'setup <token> used'],
    ['code ABCDE-12345 used', 'code <code> used'],
    ['call +91 98765 43210 now', 'call <phone> now'],
    ['otp 482913 wrong', 'otp <number> wrong'],
  ])('%s', (text, cleaned) => {
    expect(cleanErrorText(text, 300)).toBe(cleaned);
  });

  it('keeps a long name of the code, which has no digit', () => {
    expect(cleanErrorText('at useDashboardSessionQueryOptions (x.js:12:345)', 300)).toBe(
      'at useDashboardSessionQueryOptions (x.js:12:345)',
    );
  });

  it('cuts first and stays within the length, even when a mask is longer', () => {
    expect(cleanErrorText('a'.repeat(5000), 300)).toHaveLength(300);
    expect(cleanErrorText('123456', 6)).toHaveLength(6);
  });

  it('an address that the cut goes through is left out whole, wherever the cut is', () => {
    const text = 'No account for (asha.rao@example.com) and more.';
    const from = text.indexOf('asha');
    const to = text.indexOf(')');
    for (let cut = from + 1; cut < to; cut += 1) {
      expect(cleanErrorText(text, cut), String(cut)).toBe('No account for (');
    }
    // A cut at its end is not through it: the whole address is masked, then cut again.
    expect(cleanErrorText(text, to)).toBe('No account for (<email>');
  });

  it('a cut through a word that is no address keeps the start of the word', () => {
    expect(cleanErrorText('Cannot read properties', 15)).toBe('Cannot read pro');
    expect(cleanErrorText('Cannot read properties of a@b.co', 15)).toBe('Cannot read pro');
    expect(cleanErrorText('scope@pack', 300)).toBe('scope@pack');
  });

  it('a very long text is cleaned at once (docs/RULES.md CR-40)', () => {
    const started = performance.now();
    cleanErrorText('a@'.repeat(200_000), 2000);
    cleanErrorText(`${'a'.repeat(200_000)}@`, 2000);
    cleanErrorText('a'.repeat(200_000), 200_000);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('createErrorReporter (SR-099, D-505)', () => {
  it('sends an error as the route of logs takes it', () => {
    const { reporter, send } = reporterWith();
    const error = new TypeError('Cannot read asha@example.com');
    error.stack = 'TypeError: Cannot read asha@example.com\n    at x (app.js:1:2)';
    reporter.report(error);
    const [report] = send.mock.calls[0] ?? [];
    expect(report).toEqual({
      kind: 'error',
      pageLoadId: 'page-load-0001',
      route: '/staff/:accountId',
      type: 'TypeError',
      message: 'Cannot read <email>',
      stack: 'TypeError: Cannot read <email>\n    at x (app.js:1:2)',
      appVersion: '1.0.0',
      deviceAt: '2026-12-12T10:00:00.000Z',
    });
    expect(body.safeParse(report).success).toBe(true);
  });

  it('a thrown value that is no error, and an empty one', () => {
    const { reporter, send } = reporterWith();
    reporter.report('plain words');
    reporter.report(undefined);
    reporter.report(new Error(''));
    expect(send.mock.calls.map(([report]) => [report.type, report.message])).toEqual([
      ['string', 'plain words'],
      ['undefined', 'A thrown value.'],
      ['Error', 'No message.'],
    ]);
    for (const [report] of send.mock.calls) expect(body.safeParse(report).success).toBe(true);
  });

  it('a CSP block says what was blocked, without its path', () => {
    const { reporter, send } = reporterWith();
    reporter.reportViolation({
      effectiveDirective: 'connect-src',
      blockedURI: 'https://evil.example/collect?email=a@b.co',
    });
    reporter.reportViolation({ effectiveDirective: 'script-src-elem', blockedURI: 'inline' });
    reporter.reportViolation({ effectiveDirective: 'img-src', blockedURI: 'data:image/png;x' });
    reporter.reportViolation({ effectiveDirective: '', blockedURI: 'not a url' });
    expect(send.mock.calls.map(([report]) => [report.kind, report.type, report.message])).toEqual([
      ['csp', 'csp:connect-src', 'The CSP blocked https://evil.example (connect-src).'],
      ['csp', 'csp:script-src-elem', 'The CSP blocked inline (script-src-elem).'],
      ['csp', 'csp:img-src', 'The CSP blocked data (img-src).'],
      ['csp', 'csp:unknown', 'The CSP blocked a resource (unknown).'],
    ]);
  });

  it('one error object once, and as many reports a page load as the contracts say at most', () => {
    const { reporter, send } = reporterWith();
    const error = new Error('again');
    reporter.report(error);
    reporter.report(error);
    expect(send).toHaveBeenCalledTimes(1);
    for (let index = 0; index < 20; index += 1) reporter.report(new Error(String(index)));
    expect(send).toHaveBeenCalledTimes(CLIENT_ERRORS_PER_PAGE_LOAD);
  });

  it('a send that fails or throws is dropped, never reported again', async () => {
    const failing = vi.fn<Send>(() => Promise.reject(new Error('offline')));
    const { reporter } = reporterWith(failing);
    reporter.report(new Error('first'));
    await Promise.resolve();
    expect(failing).toHaveBeenCalledTimes(1);
    const throwing = vi.fn<Send>(() => {
      throw new Error('at once');
    });
    expect(() => {
      reporterWith(throwing).reporter.report(new Error('x'));
    }).not.toThrow();
  });

  it('listens on the window until stopped', () => {
    const { reporter, send } = reporterWith();
    const stop = reporter.install(window);
    window.dispatchEvent(
      new ErrorEvent('error', { error: new Error('window'), message: 'window' }),
    );
    const rejection = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(rejection, 'reason', { value: new Error('rejected') });
    window.dispatchEvent(rejection);
    const violation = new Event('securitypolicyviolation') as SecurityPolicyViolationEvent;
    Object.defineProperties(violation, {
      effectiveDirective: { value: 'style-src-attr' },
      blockedURI: { value: 'inline' },
    });
    window.dispatchEvent(violation);
    stop();
    window.dispatchEvent(violation);
    expect(send.mock.calls.map(([report]) => report.message)).toEqual([
      'window',
      'rejected',
      'The CSP blocked inline (style-src-attr).',
    ]);
  });

  it('makes a page load id the route takes', () => {
    const reporter = createErrorReporter({
      send: () => Promise.resolve(),
      appVersion: '1.0.0',
      route: () => '/',
    });
    expect(reporter.pageLoadId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });
});

describe('routeTemplate', () => {
  it.each([
    [[], '/'],
    [[{ route: {} }, { route: { path: '' } }], '/'],
    [
      [{ route: {} }, { route: { path: 'staff' } }, { route: { path: ':accountId' } }],
      '/staff/:accountId',
    ],
    [[{ route: { path: '/account' } }, { route: { path: 'security/' } }], '/account/security'],
    [[{ route: { path: 'a' } }, { route: { path: '/b' } }], '/b'],
    [[{ route: { path: '*' } }], '/*'],
  ])('%j is %s', (matches, template) => {
    expect(routeTemplate(matches)).toBe(template);
  });
});

describe('securityTxt (SR-103, D-505)', () => {
  it('Contact, Expires a year less a day on, and Canonical', () => {
    expect(
      securityTxtText({
        contact: 'https://github.com/o/r/security/advisories/new',
        host: 'beautinique-master.vercel.app',
        clock: createFakeClock(new Date('2026-12-12T00:00:00.000Z')),
      }),
    ).toBe(
      [
        'Contact: https://github.com/o/r/security/advisories/new',
        'Expires: 2027-12-11T00:00:00.000Z',
        'Canonical: https://beautinique-master.vercel.app/.well-known/security.txt',
        '',
      ].join('\n'),
    );
  });

  it('the plugin writes it into the build only', () => {
    const plugin = securityTxt({ contact: 'https://c.example', host: 'h.example' });
    expect(plugin.apply).toBe('build');
    const emitFile = vi.fn(() => 'id');
    plugin.generateBundle.call({ emitFile });
    expect(emitFile).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'asset', fileName: SECURITY_TXT_FILE }),
    );
  });
});

describe('gatewayProxy (D-505)', () => {
  const file = (text: string) => () => text;

  it("sends /api to the laptop's gateway with the app's own secret, the new one first", () => {
    const proxy = gatewayProxy({
      app: 'master',
      envFile: 'gateway/.env.development',
      readFile: file(
        'GATEWAY_MODE=bundle\nGATEWAY_APP_SECRETS=admin=a-value, master=new-value,master=old-value\n',
      ),
    });
    expect(proxy).toEqual({
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: false,
        headers: { [EDGE_SECRET_HEADER]: 'new-value' },
      },
    });
    expect(EDGE_SECRET_HEADER).toBe('x-beautinique-edge');
  });

  it.each([
    [
      'no file',
      () => {
        throw new Error('ENOENT');
      },
      /cannot be read: `npm run setup`/,
    ],
    [
      'the placeholder of setup',
      file('GATEWAY_APP_SECRETS=<customer=VALUE,master=VALUE>'),
      /no value for master/,
    ],
    ['no value for the app', file('GATEWAY_APP_SECRETS=admin=a-value'), /no value for master/],
    ['no key at all', file('GATEWAY_MODE=bundle'), /no value for master/],
  ])('stops with a clear message: %s', (_, readFile, message) => {
    expect(() => gatewayProxy({ app: 'master', envFile: 'x/.env.development', readFile })).toThrow(
      message,
    );
  });
});

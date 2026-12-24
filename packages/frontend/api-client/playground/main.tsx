import { PlaygroundSection, PlaygroundShell } from '@beautinique/frontend-test-utils/playground';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { createApiClient, toUiError, type UiError } from '../src/index.ts';
import { placeDemo, readDemo, refreshDemo } from './routes.ts';
import { LOG_PATH, SCENARIOS, type LoggedRequest, type Scenario } from './scenarios.ts';
import './styles.css';

interface Outcome {
  value: string | undefined;
  error: UiError | undefined;
  log: LoggedRequest[];
}

// The fake server's log is not an API call of an app, so it does not go through the client.
async function logOf(run: string): Promise<LoggedRequest[]> {
  const response = await fetch(`${LOG_PATH}?run=${encodeURIComponent(run)}`);
  return (await response.json()) as LoggedRequest[];
}

function Result({ outcome }: { outcome: Outcome }) {
  const calls = outcome.log.filter((entry) => !entry.path.endsWith('/refresh'));
  const refreshes = outcome.log.length - calls.length;
  const first = calls[0];
  const keys = new Set(calls.map((entry) => entry.idempotencyKey));
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {outcome.error === undefined ? (
        <>
          <dt className="text-foreground-muted">Answer</dt>
          <dd className="font-medium text-foreground">{outcome.value}</dd>
        </>
      ) : (
        <>
          <dt className="text-foreground-muted">Error</dt>
          <dd className="font-medium text-foreground">
            {outcome.error.kind}: {outcome.error.message}
          </dd>
          <dt className="text-foreground-muted">Ref</dt>
          <dd>{outcome.error.requestId ?? 'none'}</dd>
          <dt className="text-foreground-muted">Try again</dt>
          <dd>{outcome.error.canRetry ? 'shown' : 'not shown'}</dd>
          {outcome.error.retryAfterSeconds === undefined ? null : (
            <>
              <dt className="text-foreground-muted">Wait</dt>
              <dd>{outcome.error.retryAfterSeconds} s</dd>
            </>
          )}
          {Object.entries(outcome.error.fieldErrors).map(([field, message]) => (
            <FieldError key={field} field={field} message={message} />
          ))}
        </>
      )}
      <dt className="text-foreground-muted">Tries</dt>
      <dd>{calls.length}</dd>
      <dt className="text-foreground-muted">Refreshes</dt>
      <dd>{refreshes}</dd>
      <dt className="text-foreground-muted">Headers</dt>
      <dd>
        {first === undefined
          ? 'none seen'
          : `X-Beautinique-App: ${first.app ?? 'none'}, X-App-Version: ${first.appVersion ?? 'none'}`}
      </dd>
      <dt className="text-foreground-muted">Key</dt>
      <dd>
        {first?.idempotencyKey == null
          ? 'none'
          : keys.size === 1
            ? 'the same on every try'
            : 'changed between tries'}
      </dd>
    </dl>
  );
}

function FieldError({ field, message }: { field: string; message: string }) {
  return (
    <>
      <dt className="text-foreground-muted">{field}</dt>
      <dd className="font-medium text-foreground">{message}</dd>
    </>
  );
}

function ScenarioCard({
  scenario,
  run,
}: {
  scenario: Scenario;
  run: (scenario: Scenario) => Promise<Outcome>;
}) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | undefined>();
  const start = async () => {
    setBusy(true);
    setOutcome(undefined);
    try {
      setOutcome(await run(scenario));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-foreground">{scenario.title}</h3>
          <p className="text-sm text-foreground-muted">
            {scenario.method}. {scenario.server}
          </p>
        </div>
        <button
          type="button"
          aria-label={`Run: ${scenario.title}`}
          disabled={busy}
          onClick={() => {
            void start();
          }}
          className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground transition-colors duration-fast hover:bg-brand-hover focus-visible:focus-ring disabled:opacity-60"
        >
          {busy ? 'Running' : 'Run'}
        </button>
      </div>
      <output aria-label={`Result: ${scenario.title}`} aria-live="polite" className="block min-h-6">
        {outcome === undefined ? null : <Result outcome={outcome} />}
      </output>
    </li>
  );
}

function App() {
  const [notices, setNotices] = useState<string[]>([]);
  const [api] = useState(() =>
    createApiClient({
      app: 'customer',
      appVersion: '1.4.0',
      routes: { readDemo, placeDemo },
      refreshRoute: refreshDemo,
      timeoutMs: 800,
      onSessionEnd: () => {
        setNotices((all) => [...all, 'The session ended: the app goes to sign-in.']);
      },
      onAppOutdated: () => {
        setNotices((all) => [...all, 'A new version is available.']);
      },
    }),
  );

  const run = async (scenario: Scenario): Promise<Outcome> => {
    const id = crypto.randomUUID();
    const input = { params: { scenario: scenario.id }, query: { run: id } };
    const route = scenario.method === 'GET' ? readDemo : placeDemo;
    let value: string | undefined;
    let error: UiError | undefined;
    try {
      const answer =
        scenario.method === 'GET'
          ? await api.readDemo(input)
          : await api.placeDemo.mutation().mutationFn({ ...input, body: { note: 'Gift wrap' } });
      value = answer.value;
    } catch (failure) {
      error = toUiError(failure, route);
    }
    return { value, error, log: await logOf(id) };
  };

  return (
    <PlaygroundShell title="@beautinique/frontend-api-client">
      <h1 className="font-display text-3xl font-semibold">API client</h1>
      <PlaygroundSection title="Calls">
        <p className="mb-4 max-w-reading text-sm text-foreground-muted">
          Each card calls a fake API through the client, and shows what the screen gets and what the
          server saw.
        </p>
        <ul className="grid gap-4 md:grid-cols-2">
          {SCENARIOS.map((scenario) => (
            <ScenarioCard key={scenario.id} scenario={scenario} run={run} />
          ))}
        </ul>
      </PlaygroundSection>
      <PlaygroundSection title="What the app was told">
        <output aria-label="Notices" aria-live="polite" className="block text-sm text-foreground">
          {notices.length === 0 ? (
            'Nothing yet.'
          ) : (
            <ul className="list-disc pl-5">
              {notices.map((notice, index) => (
                <li key={`${notice}-${String(index)}`}>{notice}</li>
              ))}
            </ul>
          )}
        </output>
      </PlaygroundSection>
    </PlaygroundShell>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

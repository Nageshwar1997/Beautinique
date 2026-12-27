import { useCan } from '@beautinique/frontend-authz';
import { Badge, Button, IconButton } from '@beautinique/frontend-components';
import { CheckIcon, CopyIcon } from '@beautinique/frontend-icons';
import { logsPermissions } from '@beautinique/shared-contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  isReadEntry,
  type AuditEntry,
  type FilterKey,
  type RequestLogItem,
  type SecurityEvent,
} from './audit-views.ts';
import { at, serviceName, times } from './format.ts';
import { roleOfEntry } from './role-names.ts';

// What a row of the Audit page shows when opened (D-517): every field, the full ids to copy, and
// the next read from here: only this account, only this request, the request's logs.

export interface DetailProps {
  /** The signed-in account: "You" in place of its id. */
  self: string;
  /** Reads this list again with a filter more, in the same window. */
  onNarrow: (filter: Partial<Record<FilterKey, string>>) => void;
  /** Reads the request logs of one request around a time. */
  onRequestLogs: (requestId: string, around: string) => void;
}

/** One fact of the detail; a missing value says "None". */
function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-foreground-muted">{term}</dt>
      <dd className="min-w-0 font-medium wrap-anywhere">{children ?? 'None'}</dd>
    </>
  );
}

function Facts({ children }: { children: ReactNode }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">{children}</dl>
  );
}

/** A long id in full, with a button that copies it. */
export function IdValue({ id, label }: { id: string; label: string }) {
  const code = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => {
      setCopied(false);
    }, 2000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [copied]);
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <code ref={code} className="min-w-0 font-mono text-sm break-all">
        {id}
      </code>
      <IconButton
        size="sm"
        label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
        icon={copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
        onPress={() => {
          navigator.clipboard.writeText(id).then(
            () => {
              setCopied(true);
            },
            () => {
              // No clipboard: the id is selected, to copy by hand.
              const selection = window.getSelection();
              if (code.current !== null && selection !== null) {
                selection.selectAllChildren(code.current);
              }
            },
          );
        }}
      />
      <span role="status" className="sr-only">
        {copied ? `${label} copied` : ''}
      </span>
    </span>
  );
}

/** The account, as "You" or its id to copy. */
function Account({ accountId, self }: { accountId: string | null | undefined; self: string }) {
  if (accountId === null || accountId === undefined) return null;
  return (
    <span className="flex flex-col gap-0.5">
      {accountId === self ? <span>You</span> : null}
      <IdValue id={accountId} label="Account id" />
    </span>
  );
}

/** The buttons under a detail: the next read from here. */
function NextReads({
  accountId,
  requestId,
  around,
  props,
  filterRequest = true,
  logsLink = true,
}: {
  accountId: string | null | undefined;
  requestId: string | null | undefined;
  around: string;
  props: DetailProps;
  /** Whether this list filters by a request id (the security events do not). */
  filterRequest?: boolean;
  /** Whether to offer the request's logs (not on the request logs themselves). */
  logsLink?: boolean;
}) {
  const logs = useCan(logsPermissions.requestsRead.name);
  const hasAccount = accountId !== null && accountId !== undefined;
  const hasRequest = requestId !== null && requestId !== undefined;
  if (!hasAccount && !hasRequest) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {hasAccount ? (
        <Button
          variant="outline"
          size="sm"
          onPress={() => {
            props.onNarrow({ account: accountId });
          }}
        >
          Only this account
        </Button>
      ) : null}
      {hasRequest && filterRequest ? (
        <Button
          variant="outline"
          size="sm"
          onPress={() => {
            props.onNarrow({ request: requestId });
          }}
        >
          Only this request
        </Button>
      ) : null}
      {hasRequest && logs && logsLink ? (
        <Button
          variant="outline"
          size="sm"
          onPress={() => {
            props.onRequestLogs(requestId, around);
          }}
        >
          Request logs
        </Button>
      ) : null}
    </div>
  );
}

/** "Succeeded" or "Denied", in its colour. */
export function ResultBadge({ result }: { result: AuditEntry['result'] }) {
  return result === 'succeeded' ? (
    <Badge tone="success">Succeeded</Badge>
  ) : (
    <Badge tone="error">Denied</Badge>
  );
}

/** The role someone acted with: one that Master made has its id beside the role it is under. */
function Role({ role }: { role: string }) {
  const { words, id } = roleOfEntry(role);
  return id === null ? (
    words
  ) : (
    <span className="flex flex-col gap-0.5">
      <span>{words}</span>
      <IdValue id={id} label="Role id" />
    </span>
  );
}

/** An audit entry: who did what to what, the fields it changed, and its hash. */
export function EntryDetail({ entry, ...props }: DetailProps & { entry: AuditEntry }) {
  const { actor } = entry;
  // A read changes nothing: its `changes` are the filters it was given, by name only (D-487).
  const read = isReadEntry(entry);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <ResultBadge result={entry.result} />
        <Badge>{serviceName(entry.service)}</Badge>
      </div>
      <Facts>
        <Fact term="When">{at(entry.occurredAt)}</Fact>
        <Fact term="Kept">{at(entry.recordedAt)}</Fact>
        <Fact term="Who">
          {actor === null ? (
            'The system'
          ) : (
            <Account accountId={actor.accountId} self={props.self} />
          )}
        </Fact>
        {actor === null ? null : (
          <>
            <Fact term="Role">{actor.role === null ? null : <Role role={actor.role} />}</Fact>
            <Fact term="App">{serviceName(actor.app)}</Fact>
            <Fact term="Session">
              <IdValue id={actor.sessionId} label="Session id" />
            </Fact>
          </>
        )}
        <Fact term="Permission">{entry.permission}</Fact>
        <Fact term="On">
          {entry.target === null ? null : (
            <span className="flex flex-col gap-0.5">
              <span>{entry.target.type}</span>
              <IdValue id={entry.target.id} label="Target id" />
            </span>
          )}
        </Fact>
        {entry.scope === null ? null : (
          <Fact term="Scope">
            {entry.scope.id === undefined
              ? entry.scope.type
              : `${entry.scope.type} ${entry.scope.id}`}
          </Fact>
        )}
        <Fact term="Their reason">{entry.reason}</Fact>
        <Fact term="Network">{entry.ip}</Fact>
        <Fact term="Browser">{entry.browser}</Fact>
        <Fact term="Request">
          {entry.requestId === null ? null : <IdValue id={entry.requestId} label="Request id" />}
        </Fact>
      </Facts>
      <section aria-labelledby="entry-changes" className="flex flex-col gap-2">
        <h3 id="entry-changes" className="font-semibold">
          {read ? 'Filters' : 'Changes'}
        </h3>
        {entry.changes.length === 0 ? (
          <p className="text-sm text-foreground-muted">
            {read ? 'No filter given.' : 'No field changed.'}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border text-sm">
            {entry.changes.map((change) => (
              <li key={change.field} className="flex flex-col gap-1 p-3">
                <span className="font-medium">{change.field}</span>
                {change.shown ? (
                  <span className="text-foreground-muted wrap-anywhere">
                    {/* The same on both sides says of what the others changed, such as the place. */}
                    {change.before === change.after
                      ? JSON.stringify(change.after)
                      : `${JSON.stringify(change.before)} → ${JSON.stringify(change.after)}`}
                  </span>
                ) : (
                  <span className="text-foreground-muted">
                    {read ? 'Given; its value is not kept.' : 'Changed; its values are not kept.'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Facts>
        <Fact term="Hash">
          <IdValue id={entry.contentHash} label="Hash" />
        </Fact>
      </Facts>
      <NextReads
        accountId={actor?.accountId}
        requestId={entry.requestId}
        around={entry.occurredAt}
        props={props}
      />
    </div>
  );
}

/** A security event, or a minute's count of one kind. */
export function EventDetail({ event, ...props }: DetailProps & { event: SecurityEvent }) {
  return (
    <div className="flex flex-col gap-5">
      <Facts>
        <Fact term="How often">{times(event.count)}</Fact>
        <Fact term="First">{at(event.firstAt)}</Fact>
        <Fact term="Last">{at(event.lastAt)}</Fact>
        <Fact term="Account">
          <Account accountId={event.accountId} self={props.self} />
        </Fact>
        <Fact term="App">{event.app === null ? null : serviceName(event.app)}</Fact>
        <Fact term="Session">
          {event.sessionId === null ? null : <IdValue id={event.sessionId} label="Session id" />}
        </Fact>
        <Fact term="Network">{event.ip}</Fact>
        <Fact term="Browser">{event.browser}</Fact>
        <Fact term="Request">
          {event.requestId === null ? null : <IdValue id={event.requestId} label="Request id" />}
        </Fact>
      </Facts>
      {event.counted ? (
        <p className="text-sm text-foreground-muted">
          Counted: the same kind from one network and account in one minute is one row.
        </p>
      ) : null}
      <NextReads
        accountId={event.accountId}
        requestId={event.requestId}
        around={event.lastAt}
        props={props}
        filterRequest={false}
      />
    </div>
  );
}

/** What a summary counts, by the kind of its lines. */
const SUMMARY_WHAT = {
  rejected: 'Rejected requests',
  wake: 'Wakes of the server',
  ping: 'Pings from outside',
} as const;

/** A request's line, or the count of one network's lines over the limit. */
export function LogDetail({ item, ...props }: DetailProps & { item: RequestLogItem }) {
  if (item.kind === 'summary') {
    return (
      <Facts>
        <Fact term="What">{SUMMARY_WHAT[item.of]}</Fact>
        <Fact term="Route">{item.route}</Fact>
        <Fact term="Network">{item.network}</Fact>
        <Fact term="How often">{times(item.count)}</Fact>
        <Fact term="First">{at(item.firstAt)}</Fact>
        <Fact term="Last">{at(item.lastAt)}</Fact>
      </Facts>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <Facts>
        <Fact term="When">{at(item.at)}</Fact>
        <Fact term="Status">{item.status}</Fact>
        <Fact term="Took">{`${String(item.durationMs)} ms`}</Fact>
        <Fact term="Error">{item.errorCode}</Fact>
        <Fact term="App">{item.app === undefined ? null : serviceName(item.app)}</Fact>
        <Fact term="Account">
          <Account accountId={item.accountId} self={props.self} />
        </Fact>
        <Fact term="Network">{item.ip}</Fact>
        <Fact term="Browser">{item.agent}</Fact>
        <Fact term="Request">
          <IdValue id={item.requestId} label="Request id" />
        </Fact>
        {item.background === true ? <Fact term="Asked by">The app, in the background</Fact> : null}
      </Facts>
      <NextReads
        accountId={undefined}
        requestId={item.requestId}
        around={item.at}
        props={props}
        logsLink={false}
      />
    </div>
  );
}

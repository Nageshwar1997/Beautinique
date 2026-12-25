import { NO_WORD_KINDS, outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { Card, Choices, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  isStepUpCancelled,
  useStaffAuth,
  useStaffSession,
  useStepUp,
} from '@beautinique/frontend-auth-ui';
import { useCan, usePermissions } from '@beautinique/frontend-authz';
import {
  Badge,
  Button,
  Dialog,
  FieldRow,
  IconButton,
  Skeleton,
} from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import {
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { PlusIcon, RefreshIcon, SignOutIcon } from '@beautinique/frontend-icons';
import {
  ALLOWLIST_NOTE_MAX,
  gatewayPermissions,
  identityPermissions,
} from '@beautinique/shared-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { strictObject, string } from 'zod';

import { who } from './audit-views.ts';
import type { MasterClient } from './client.ts';
import { useFocusAfterChange } from './focus.ts';
import { at } from './format.ts';
import { useMasterClient } from './master.tsx';

// The Access page (D-521): who may sign in to the live site (the allowlist, read and changed with a
// fresh code), and in an emergency the kill switches that pause a flow for every user, with the end
// of every other session. Each tab needs its own permission, and the address keeps the tab.

type AllowlistEntry = Awaited<ReturnType<MasterClient['allowlist']>>['entries'][number];
type SwitchItem = Awaited<ReturnType<MasterClient['killSwitches']>>['switches'][number];
type AnsweredSwitch = Extract<SwitchItem, { state: 'answered' }>;

/** The tabs, in their order, each with the permission that shows it. */
export const ACCESS_TABS = Object.freeze([
  {
    id: 'allowlist',
    label: 'Allowlist',
    permission: identityPermissions.allowlistRead.name,
  },
  {
    id: 'switches',
    label: 'Kill switches',
    permission: gatewayPermissions.killSwitchRead.name,
  },
] as const);

/** The allowlist's query: only this page reads it, and leaving the page drops it. */
const ALLOWLIST_KEY = 'access-allowlist';

/** The longest email the apps take (RFC 5321). */
const EMAIL_MAX = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const addSchema = strictObject({
  email: string()
    .trim()
    .min(1, 'Write the email.')
    .max(EMAIL_MAX, `An email is ${String(EMAIL_MAX)} characters or less.`)
    .regex(EMAIL, 'Write an email like name@example.com.'),
  note: string()
    .trim()
    .max(ALLOWLIST_NOTE_MAX, `The note is ${String(ALLOWLIST_NOTE_MAX)} characters or less.`),
});

/** A yes-or-no dialog of the page (DS-6.12): the action waits for its answer and closes after it. */
function ConfirmDialog({
  title,
  isOpen,
  focusAfter,
  isPending,
  confirm,
  destructive,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  isOpen: boolean;
  /** Where the focus goes when the button that opened it has gone (DS-8.4). */
  focusAfter?: RefObject<HTMLElement | null>;
  isPending: boolean;
  confirm: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      title={title}
      isOpen={isOpen}
      {...(focusAfter === undefined ? {} : { focusAfter })}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close} isDisabled={isPending}>
            Cancel
          </Button>
          <Button
            variant={destructive === true ? 'destructive' : 'primary'}
            isPending={isPending}
            onPress={onConfirm}
          >
            {confirm}
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-2 text-sm text-foreground-muted">{children}</div>
    </Dialog>
  );
}

/** "Add email": one email, never its + aliases, with a note; the server checks it again. */
function AddEmail({ onAdded }: { onAdded: () => Promise<unknown> }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const form = useZodForm(addSchema, { defaultValues: { email: '', note: '' } });
  return (
    <Form
      form={form}
      aria-label="Add an email to the allowlist"
      onSubmit={async ({ email, note }) => {
        try {
          const added = await stepUp.run(
            () => client.allowlistAdd({ body: { email, ...(note === '' ? {} : { note }) } }),
            `Add ${email} to the allowlist`,
          );
          form.reset({ email: '', note: '' });
          toasts.add({ title: `${added.email} can sign in now`, tone: 'success' });
          await onAdded();
        } catch (error) {
          // No code given (Cancel, Escape, a tap outside the dialog): nothing was sent, and the
          // form stays as it was, with no message.
          if (isStepUpCancelled(error)) return;
          const failure = toUiError(error, client.allowlistAdd.route);
          // With no word of the server it may be on the list all the same: the list says it.
          if (NO_WORD_KINDS.has(failure.kind)) void onAdded();
          applyServerErrors(form, {
            message: failure.message,
            fieldErrors: failure.fieldErrors,
            requestId: failure.requestId ?? null,
          });
        }
      }}
    >
      <FormError />
      <FieldRow className="md:grid-cols-2">
        <TextFormField
          control={form.control}
          name="email"
          label="Email"
          type="email"
          autoComplete="off"
          maxLength={EMAIL_MAX}
          description="This email only, not its + aliases."
          isRequired
        />
        <TextFormField
          control={form.control}
          name="note"
          label="Note"
          description="Who it is, or why. Optional."
          maxLength={ALLOWLIST_NOTE_MAX}
        />
      </FieldRow>
      <SubmitButton variant="primary" className="self-start" startIcon={<PlusIcon size={20} />}>
        Add email
      </SubmitButton>
    </Form>
  );
}

function RemoveDialog({
  entry,
  readAgain,
  focusAfter,
  onSent,
  onClose,
}: {
  entry: AllowlistEntry | null;
  /** Reads the list again, and gives its entries; `undefined` when it could not be read. */
  readAgain: () => Promise<readonly AllowlistEntry[] | undefined>;
  /** The part of the list, for when the entry has gone. */
  focusAfter: RefObject<HTMLElement | null>;
  /** The answer is there, whatever it says: the list is read again. */
  onSent: () => void;
  onClose: () => void;
}) {
  // The last entry stays on the dialog while it leaves.
  const [last, setLast] = useState(entry);
  if (entry !== null && entry !== last) setLast(entry);
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const removed = (what: AllowlistEntry) => {
    toasts.add({
      title: `${what.email} is off the allowlist`,
      description: 'Its sessions have ended.',
      tone: 'success',
    });
  };
  const remove = useMutation({
    mutationFn: (what: AllowlistEntry) =>
      stepUp.run(
        () => client.allowlistRemove({ params: { entryId: what.id } }),
        `Remove ${what.email} from the allowlist`,
      ),
    onSuccess: (_answer, what) => {
      removed(what);
    },
    onError: async (error, what) => {
      // No code given: nothing was sent, and the dialog just closes.
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.allowlistRemove.route);
      const went = await outcomeOf(
        failure,
        readAgain,
        (entries) => !entries.some(({ id }) => id === what.id),
      );
      if (went === 'done') {
        removed(what);
        return;
      }
      toasts.add({
        title: went === 'unknown' ? `Not known whether ${what.email} was removed` : 'Not removed',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: async () => {
      onSent();
      onClose();
      await queryClient.invalidateQueries({ queryKey: [ALLOWLIST_KEY] });
    },
  });
  return (
    <ConfirmDialog
      title={`Remove ${last?.email ?? 'this email'}?`}
      isOpen={entry !== null}
      focusAfter={focusAfter}
      isPending={remove.isPending}
      confirm="Remove"
      destructive
      onConfirm={() => {
        if (entry !== null) remove.mutate(entry);
      }}
      onClose={onClose}
    >
      <p>
        Their sessions end now, in every app, and they can no longer sign up or sign in. The change
        is kept in the audit trail with your name.
      </p>
    </ConfirmDialog>
  );
}

/** The allowlist: read with a fresh code, never before "Show the allowlist" (D-521 rule 5). */
function Allowlist({ part }: { part: RefObject<HTMLElement | null> }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const queryClient = useQueryClient();
  const canChange = useCan(identityPermissions.allowlistChange.name);
  const [shown, setShown] = useState(false);
  const [removing, setRemoving] = useState<AllowlistEntry | null>(null);
  const list = useQuery({
    queryKey: [ALLOWLIST_KEY],
    queryFn: async ({ signal }) => {
      try {
        return await stepUp.run(
          () => client.allowlist(undefined, { signal }),
          'Read the allowlist',
        );
      } catch (error) {
        // No code given (Cancel, Escape or a click outside the dialog, such as on the other tab):
        // nothing was read, so the page is as before "Show the allowlist", with no error.
        if (isStepUpCancelled(error)) setShown(false);
        throw error;
      }
    },
    enabled: shown,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const focusAfterChange = useFocusAfterChange(list.data);
  // Leaving the page drops the list read here.
  useEffect(
    () => () => {
      queryClient.removeQueries({ queryKey: [ALLOWLIST_KEY] });
    },
    [queryClient],
  );
  const refresh = () => queryClient.invalidateQueries({ queryKey: [ALLOWLIST_KEY] });

  if (!shown) {
    return (
      <Card id="access-allowlist-read" title="Allowlist" index={0}>
        <p className="text-sm text-foreground-muted">
          The emails that may sign up and sign in on the live site. Reading the list needs a fresh
          code from your authenticator.
        </p>
        <Button
          variant="primary"
          className="self-start"
          onPress={() => {
            // This button goes, and the code dialog gives the focus back to what stays (DS-8.4).
            part.current?.focus();
            setShown(true);
          }}
        >
          Show the allowlist
        </Button>
      </Card>
    );
  }

  const columns: DataColumn<AllowlistEntry>[] = [
    {
      id: 'email',
      header: 'Email',
      isRowHeader: true,
      cell: (entry) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="wrap-anywhere">{entry.email}</span>
          {entry.keepsYouIn ? (
            <Badge tone="brand" dot>
              Lets you in
            </Badge>
          ) : null}
        </span>
      ),
    },
    {
      id: 'kind',
      header: 'Type',
      cell: (entry) => (entry.kind === 'exact' ? 'This email' : 'With its + aliases'),
    },
    {
      id: 'note',
      header: 'Note',
      cell: (entry) => <span className="wrap-anywhere">{entry.note ?? 'None'}</span>,
    },
    {
      id: 'added',
      header: 'Added',
      cell: (entry) => at(entry.addedAt),
      className: 'whitespace-nowrap',
    },
  ];
  if (canChange) {
    columns.push({
      id: 'remove',
      header: 'Action',
      className: 'text-end',
      cell: (entry) => (
        <Button
          variant="secondary"
          size="sm"
          isDisabled={entry.keepsYouIn}
          aria-label={
            entry.keepsYouIn
              ? `${entry.email} lets you in: it cannot be removed`
              : `Remove ${entry.email}`
          }
          onPress={() => {
            setRemoving(entry);
          }}
        >
          Remove
        </Button>
      ),
    });
  }
  const rows = list.data?.entries ?? [];
  const problem = <ReadProblem page={list} route={client.allowlist.route} what="The allowlist" />;
  return (
    <div className="flex flex-col gap-4">
      {canChange ? (
        <Card id="access-allowlist-add" title="Add email" index={0}>
          <AddEmail onAdded={refresh} />
        </Card>
      ) : null}
      {list.isLoadingError ? null : problem}
      <DataTable
        label="Allowlist"
        columns={columns}
        rows={rows}
        rowKey={(entry) => entry.id}
        isLoading={list.isPending}
        loadingLabel="Loading the allowlist"
        {...(list.isLoadingError ? { error: problem } : {})}
        empty="No email is on the allowlist."
      />
      {list.data === undefined ? null : (
        <p role="status" className="text-sm text-foreground-muted">
          {rows.length === 1 ? '1 email.' : `${String(rows.length)} emails.`}
        </p>
      )}
      <RemoveDialog
        entry={removing}
        readAgain={async () => {
          const again = await list.refetch();
          return again.isSuccess ? again.data.entries : undefined;
        }}
        focusAfter={part}
        onSent={() => {
          focusAfterChange(() => part.current);
        }}
        onClose={() => {
          setRemoving(null);
        }}
      />
    </div>
  );
}

/** One kill switch: what it stops, what users see, and its state (D-521 rule 5). */
function SwitchCard({
  item,
  index,
  onChange,
}: {
  item: SwitchItem;
  index: number;
  onChange: (item: AnsweredSwitch) => void;
}) {
  const self = useStaffSession().session.accountId;
  const canChange = useCan(gatewayPermissions.killSwitchChange.name);
  const id = `switch-${item.key.replace('.', '-')}`;
  if (item.state === 'not_answering') {
    return (
      <Card
        id={id}
        title={item.title}
        index={index}
        aside={
          <Badge tone="error" dot>
            Not answering
          </Badge>
        }
      >
        <p className="text-sm text-foreground-muted">
          Its service did not answer within 5 seconds, so this switch cannot be read or changed now.
          Refresh to ask again.
        </p>
      </Card>
    );
  }
  return (
    <Card
      id={id}
      title={item.title}
      index={index}
      {...(item.on ? { className: 'border-error/40' } : {})}
      aside={
        item.on ? (
          <Badge tone="error" dot>
            Paused
          </Badge>
        ) : (
          <Badge tone="success" dot>
            Running
          </Badge>
        )
      }
    >
      <p className="text-sm">{item.description}</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-foreground-muted">Users see</dt>
        <dd className="font-medium">“{item.message}”</dd>
        <dt className="text-foreground-muted">Last change</dt>
        <dd>
          {item.changedAt === null
            ? 'Never changed'
            : `${at(item.changedAt)} by ${who(item.changedBy, self, 'an account')}`}
        </dd>
      </dl>
      {canChange ? (
        <Button
          variant={item.on ? 'primary' : 'destructive'}
          className="self-start"
          onPress={() => {
            onChange(item);
          }}
        >
          {item.on ? `Resume ${item.title.toLowerCase()}` : `Pause ${item.title.toLowerCase()}`}
        </Button>
      ) : null}
    </Card>
  );
}

function SwitchDialog({
  item,
  readAgain,
  onClose,
}: {
  item: AnsweredSwitch | null;
  /** Reads the switches again, and gives them; `undefined` when they could not be read. */
  readAgain: () => Promise<readonly SwitchItem[] | undefined>;
  onClose: () => void;
}) {
  const [last, setLast] = useState(item);
  if (item !== null && item !== last) setLast(item);
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const pausing = last?.on === false;
  const name = last?.title.toLowerCase() ?? 'this flow';
  const changed = (what: AnsweredSwitch, isPaused: boolean) => {
    toasts.add({
      title: isPaused ? `${what.title} paused` : `${what.title} running again`,
      tone: isPaused ? 'warning' : 'success',
    });
  };
  const change = useMutation({
    mutationFn: (what: AnsweredSwitch) =>
      stepUp.run(
        () => client.setKillSwitch({ params: { key: what.key }, body: { on: !what.on } }),
        `${what.on ? 'Resume' : 'Pause'} ${what.title.toLowerCase()}`,
      ),
    onSuccess: (state, what) => {
      changed(what, state.on);
    },
    onError: async (error, what) => {
      // No code given: nothing was sent, and the dialog just closes.
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.setKillSwitch.route);
      const went = await outcomeOf(failure, readAgain, (switches) => {
        const its = switches.find(({ key }) => key === what.key);
        return its?.state === 'answered' ? its.on !== what.on : undefined;
      });
      if (went === 'done') {
        changed(what, !what.on);
        return;
      }
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it changed' : 'Not changed',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: async () => {
      onClose();
      await queryClient.invalidateQueries({ queryKey: client.killSwitches.routeKey });
    },
  });
  return (
    <ConfirmDialog
      title={pausing ? `Pause ${name}?` : `Resume ${name}?`}
      isOpen={item !== null}
      isPending={change.isPending}
      confirm={pausing ? `Pause ${name}` : `Resume ${name}`}
      destructive={pausing}
      onConfirm={() => {
        if (item !== null) change.mutate(item);
      }}
      onClose={onClose}
    >
      {pausing ? (
        <>
          <p>{last.description}</p>
          <p>
            Users see: “{last.message}” You get an alert, and the change is kept in the audit trail
            with your name.
          </p>
        </>
      ) : (
        <p>
          It works again for every user at once. The change is kept in the audit trail with your
          name.
        </p>
      )}
    </ConfirmDialog>
  );
}

/** "End all sessions": every session of every app but this one (D-521 rule 3). */
function EndAllSessions({ index }: { index: number }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const [asking, setAsking] = useState(false);
  const end = useMutation({
    mutationFn: () => stepUp.run(() => client.endAllSessions(), 'End every other session'),
    onSuccess: ({ ended }) => {
      toasts.add({
        title: ended === 1 ? '1 session ended' : `${String(ended)} sessions ended`,
        description: 'You are still signed in here.',
        tone: 'success',
      });
    },
    onError: (error) => {
      // No code given: nothing was sent, and the dialog just closes.
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.endAllSessions.route);
      toasts.add({
        // Nothing tells how many sessions there are, so with no word of the server nobody can say.
        title: NO_WORD_KINDS.has(failure.kind)
          ? 'Not known whether the sessions ended'
          : 'No session ended',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: () => {
      setAsking(false);
    },
  });
  return (
    <Card id="access-end-all" title="End all sessions" index={index} className="lg:col-span-2">
      <p className="text-sm text-foreground-muted">
        Signs out everyone in every app, staff and customers alike, all but this session. Use it
        when an account or a device may be in the wrong hands.
      </p>
      <Button
        variant="destructive"
        className="self-start"
        startIcon={<SignOutIcon size={20} />}
        onPress={() => {
          setAsking(true);
        }}
      >
        End all sessions
      </Button>
      <ConfirmDialog
        title="End every other session?"
        isOpen={asking}
        isPending={end.isPending}
        confirm="End all sessions"
        destructive
        onConfirm={() => {
          end.mutate();
        }}
        onClose={() => {
          setAsking(false);
        }}
      >
        <p>Every other session ends now, in every app. You stay signed in here.</p>
        <p>
          Everyone else signs in again. It is kept in the audit trail with your name, and you get an
          alert.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

function SwitchesSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-4 lg:grid-cols-2">
      <p role="status" className="sr-only">
        Loading the kill switches
      </p>
      {['a', 'b'].map((key) => (
        <Skeleton key={key} shape="block" className="h-40 w-full" />
      ))}
    </div>
  );
}

/** The kill switches, each from its own service, and the end of every other session. */
function Switches() {
  const client = useMasterClient();
  const canEndAll = useCan(identityPermissions.sessionsEndAll.name);
  const queryClient = useQueryClient();
  const status = useQuery(client.killSwitches.query());
  const [changing, setChanging] = useState<AnsweredSwitch | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: client.killSwitches.routeKey });
  const count = status.data?.switches.length ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-foreground-muted">
          A paused flow stops for every user at once, and they see its message.
        </p>
        <div className="flex items-center gap-2 text-sm text-foreground-muted">
          {status.data === undefined ? null : <span>As of {at(status.data.at)}</span>}
          <IconButton
            variant="ghost"
            label="Refresh"
            icon={<RefreshIcon size={20} />}
            isPending={status.isFetching}
            onPress={() => void refresh()}
          />
        </div>
      </div>
      <ReadProblem page={status} route={client.killSwitches.route} what="The kill switches" />
      {status.isPending ? (
        <SwitchesSkeleton />
      ) : status.data === undefined ? null : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {status.data.switches.map((item, row) => (
            <SwitchCard key={item.key} item={item} index={row} onChange={setChanging} />
          ))}
          {canEndAll ? <EndAllSessions index={count} /> : null}
        </div>
      )}
      <SwitchDialog
        item={changing}
        readAgain={async () => {
          const again = await status.refetch();
          return again.isSuccess ? again.data.switches : undefined;
        }}
        onClose={() => {
          setChanging(null);
        }}
      />
    </div>
  );
}

/** The Access page: the allowlist and the kill switches as tabs, each by its own permission. */
export function Access() {
  const permissions = usePermissions();
  const location = useLocation();
  const part = useRef<HTMLElement>(null);
  const search = new URLSearchParams(location.search);
  const tabs = ACCESS_TABS.filter((each) => permissions.can(each.permission));
  const tab = tabs.find((each) => each.id === search.get('view')) ?? tabs[0];
  if (tab === undefined) return null;
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Access
        </h1>
        <p className="text-foreground-muted">
          Who may sign in to the live site, and the switches that pause a flow for every user in an
          emergency. Every change needs a fresh code and is kept in the audit trail.
        </p>
      </header>
      {tabs.length > 1 ? (
        <Choices
          label="Access"
          items={tabs.map((each) => ({
            id: each.id,
            label: each.label,
            href: `/access?view=${each.id}`,
            active: each.id === tab.id,
          }))}
        />
      ) : null}
      <section
        ref={part}
        aria-labelledby="access-tab"
        tabIndex={-1}
        className="flex flex-col gap-4 rounded-xl focus-visible:focus-ring"
      >
        <h2 id="access-tab" className="sr-only">
          {tab.label}
        </h2>
        {tab.id === 'allowlist' ? <Allowlist part={part} /> : <Switches />}
      </section>
    </div>
  );
}

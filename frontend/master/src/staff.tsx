import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { Card, Choices, ReadProblem } from '@beautinique/frontend-app-shell';
import { useSubmitChange } from '@beautinique/frontend-areas';
import {
  CopyButton,
  isStepUpCancelled,
  LeaveGuard,
  useStaffAuth,
  useStepUp,
} from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import {
  Badge,
  Button,
  Dialog,
  FieldRow,
  IconButton,
  Skeleton,
} from '@beautinique/frontend-components';
import {
  ComboBoxFormField,
  DateFormField,
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import { PlusIcon, RefreshIcon, SearchIcon } from '@beautinique/frontend-icons';
import { istDay } from '@beautinique/shared-clock';
import {
  AREA_ROLE_LEVELS,
  identityPermissions,
  isSubRoleId,
  STAFF_ACCOUNT_ROLES,
  STAFF_FIND_MAX,
  type StaffAccountRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import { useInfiniteQuery, useIsFetching, useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { strictObject, string } from 'zod';

import { ConfirmDialog } from './confirm-dialog.tsx';
import { useFocusAfterChange } from './focus.ts';
import { at, day } from './format.ts';
import { useMasterClient } from './master.tsx';
import { isReadAgain, NextPageProblem } from './next-page.tsx';
import { ROLE_NAMES, underRole } from './role-names.ts';
import { InvitesTab } from './staff-invites.tsx';
import {
  aRole,
  lastDayField,
  lastDayMax,
  PlaceFields,
  placeCodeField,
  placeRoleOf,
  placeWords,
  roleName,
  useReadPageAgain,
  type PlaceRole,
  type StaffGrant,
  type StaffMember,
} from './staff-parts.tsx';
import { RolesTab } from './staff-roles.tsx';

// The Staff page (D-545): who works here with their role and places, the invites, and the roles that
// Master makes (D-546). The role to look at is in the address (DS-5.6); a name or an email looked
// for is not, since it is personal.

const nameOf = (member: StaffMember): string => member.name ?? member.email;

/** The role in the corner of a person's card: Master's own has no place, so it is not a place's. */
const roleOf = (member: StaffMember): string => {
  const role = placeRoleOf(member);
  if (role !== null) return roleName(role);
  return member.role === null ? 'No role' : ROLE_NAMES[member.role];
};

// ---- The dialogs of one person ----

/** What a dialog of the list is open for; one is open at a time. */
type Asked =
  | { what: 'give'; member: StaffMember; role: PlaceRole }
  | { what: 'move' | 'remove'; member: StaffMember; grant: StaffGrant }
  | { what: 'reset'; member: StaffMember };

const giveSchema = (today: string) =>
  strictObject({ placeCode: placeCodeField, lastDay: lastDayField(today) });
const moveSchema = (today: string) => strictObject({ lastDay: lastDayField(today) });

interface FormProps {
  today: string;
  onSending: (isSending: boolean) => void;
  onDone: () => void;
}

function FormButtons({
  isBusy,
  onCancel,
  children,
}: {
  isBusy: boolean;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="outline" onPress={onCancel} isDisabled={isBusy}>
        Cancel
      </Button>
      {children}
    </div>
  );
}

function GiveForm({
  member,
  role,
  today,
  onSending,
  onDone,
}: FormProps & { member: StaffMember; role: PlaceRole }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const readPageAgain = useReadPageAgain();
  const submitChange = useSubmitChange();
  const form = useZodForm(giveSchema(today), {
    defaultValues: { placeCode: '', lastDay: lastDayMax(today) },
  });
  return (
    <Form
      form={form}
      aria-label={`Give ${nameOf(member)} a place`}
      onSubmit={({ placeCode, lastDay }) =>
        submitChange(form, client.roleGive.route, onSending, async () => {
          const given = await stepUp.run(
            () =>
              client.roleGive({
                params: { accountId: member.accountId },
                body: { placeCode: Number(placeCode), lastDay },
              }),
            `Give ${nameOf(member)} one more place as ${aRole(role)}`,
          );
          toasts.add({
            title: `${nameOf(member)} is ${aRole(role)} of ${placeWords(given.place)}`,
            description: `Until the end of ${day(given.lastDay)}.`,
            tone: 'success',
          });
          await readPageAgain();
          onDone();
        })
      }
    >
      <FormError />
      <PlaceFields
        level={AREA_ROLE_LEVELS[role.base]}
        onAbove={() => {
          form.setValue('placeCode', '');
        }}
      >
        {(field) => <ComboBoxFormField control={form.control} name="placeCode" {...field} />}
      </PlaceFields>
      <DateFormField
        control={form.control}
        name="lastDay"
        label="Last day"
        description="A year away at most."
        minValue={today}
        maxValue={lastDayMax(today)}
        isRequired
      />
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">Give the place</SubmitButton>
      </FormButtons>
    </Form>
  );
}

function MoveForm({
  member,
  grant,
  today,
  onSending,
  onDone,
}: FormProps & { member: StaffMember; grant: StaffGrant }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const readPageAgain = useReadPageAgain();
  const submitChange = useSubmitChange();
  const form = useZodForm(moveSchema(today), { defaultValues: { lastDay: grant.lastDay } });
  return (
    <Form
      form={form}
      aria-label={`Change the last day of ${nameOf(member)}`}
      onSubmit={({ lastDay }) =>
        submitChange(form, client.roleChange.route, onSending, async () => {
          const changed = await stepUp.run(
            () =>
              client.roleChange({
                params: { accountId: member.accountId, grantId: grant.id },
                body: { lastDay },
              }),
            `Change the last day of ${nameOf(member)}`,
          );
          toasts.add({
            title: 'Last day changed',
            description: `${nameOf(member)}, ${placeWords(grant.place)}: ${day(changed.lastDay)}.`,
            tone: 'success',
          });
          await readPageAgain();
          onDone();
        })
      }
    >
      <FormError />
      <DateFormField
        control={form.control}
        name="lastDay"
        label="Last day"
        description="From today to a year away."
        minValue={today}
        maxValue={lastDayMax(today)}
        isRequired
      />
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">Change</SubmitButton>
      </FormButtons>
    </Form>
  );
}

/** The dialog of a form: while its change is on its way it stays, since a failure must find it. */
function FormDialog({
  asked,
  today,
  onClose,
}: {
  asked: Asked | null;
  today: string;
  onClose: () => void;
}) {
  const open = asked?.what === 'give' || asked?.what === 'move' ? asked : null;
  // The last one stays on the dialog while it leaves.
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  const [isSending, setSending] = useState(false);
  const props = { today, onSending: setSending, onDone: onClose };
  return (
    <Dialog
      title={
        last?.what === 'give' ? `One more place for ${nameOf(last.member)}` : 'Change the last day'
      }
      description={
        last === null
          ? undefined
          : last.what === 'give'
            ? `As ${aRole(last.role)}, the role they have.`
            : `${nameOf(last.member)}, ${placeWords(last.grant.place)}.`
      }
      isOpen={open !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isSending) onClose();
      }}
    >
      {last === null ? null : last.what === 'give' ? (
        <GiveForm key={last.member.accountId} member={last.member} role={last.role} {...props} />
      ) : (
        <MoveForm key={last.grant.id} member={last.member} grant={last.grant} {...props} />
      )}
    </Dialog>
  );
}

function RemoveDialog({
  asked,
  focusAfter,
  readAgain,
  onSent,
  onClose,
}: {
  asked: Asked | null;
  focusAfter: RefObject<HTMLElement | null>;
  readAgain: () => Promise<readonly StaffMember[] | undefined>;
  onSent: () => void;
  onClose: () => void;
}) {
  const open = asked?.what === 'remove' ? asked : null;
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const readPageAgain = useReadPageAgain();
  type Taken = NonNullable<typeof open>;
  const taken = ({ member, grant }: Taken) => {
    toasts.add({
      title: `${nameOf(member)} no longer has ${placeWords(grant.place)}`,
      tone: 'success',
    });
  };
  const remove = useMutation({
    mutationFn: ({ member, grant }: Taken) =>
      stepUp.run(
        () => client.roleRemove({ params: { accountId: member.accountId, grantId: grant.id } }),
        `Take ${placeWords(grant.place)} away from ${nameOf(member)}`,
      ),
    onSuccess: (_answer, what) => {
      taken(what);
    },
    onError: async (error, what) => {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.roleRemove.route);
      const went = await outcomeOf(failure, readAgain, (staff) => {
        const now = staff.find(({ accountId }) => accountId === what.member.accountId);
        return now === undefined ? undefined : !now.grants.some(({ id }) => id === what.grant.id);
      });
      if (went === 'done') {
        taken(what);
        return;
      }
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it was taken away' : 'Not taken away',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: async () => {
      onSent();
      onClose();
      await readPageAgain();
    },
  });
  return (
    <ConfirmDialog
      title={
        last === null
          ? 'Take the place away?'
          : `Take ${placeWords(last.grant.place)} away from ${nameOf(last.member)}?`
      }
      isOpen={open !== null}
      focusAfter={focusAfter}
      isPending={remove.isPending}
      confirm="Take away"
      destructive
      onConfirm={() => {
        if (open !== null) remove.mutate(open);
      }}
      onClose={onClose}
    >
      <p>It works at once.</p>
      {last?.member.grants.length === 1 ? (
        <p>This is their only place: they are signed out and cannot sign in until they have one.</p>
      ) : null}
    </ConfirmDialog>
  );
}

interface SetupToken {
  member: StaffMember;
  setupToken: string;
  expiresAt: string;
}

/**
 * The new setup token, shown once: only "I gave it to them" closes it, and leaving the page asks
 * first. Nothing else keeps it, so it goes with the dialog.
 */
function TokenDialog({ token, onClose }: { token: SetupToken | null; onClose: () => void }) {
  const text = useRef<HTMLParagraphElement>(null);
  return (
    <Dialog
      role="alertdialog"
      title={token === null ? '' : `The setup token of ${nameOf(token.member)}`}
      isOpen={token !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      footer={(close) => (
        <Button variant="primary" onPress={close}>
          I gave it to them
        </Button>
      )}
    >
      {token === null ? null : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-foreground-muted">
            Hand it to them yourself, in person or on a call: you will not see it again. With it
            they set a new password and authenticator on the setup page of their app. It works once,
            until {at(token.expiresAt)}.
          </p>
          <p
            ref={text}
            className="rounded-lg border border-border bg-surface-muted p-3 font-mono text-sm wrap-anywhere select-all"
          >
            {token.setupToken}
          </p>
          <CopyButton
            text={token.setupToken}
            label="Copy the token"
            copiedLabel="Token copied"
            target={text}
            className="self-start"
          />
          <LeaveGuard title="Leave without the setup token?" stay="Stay and copy it">
            You will not see it again. Without it, reset their authenticator once more to get
            another.
          </LeaveGuard>
        </div>
      )}
    </Dialog>
  );
}

function ResetDialog({
  asked,
  onReset,
  onClose,
}: {
  asked: Asked | null;
  onReset: (token: SetupToken) => void;
  onClose: () => void;
}) {
  const open = asked?.what === 'reset' ? asked.member : null;
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const reset = useMutation({
    mutationFn: async (member: StaffMember) => ({
      member,
      ...(await stepUp.run(
        () => client.authenticatorReset({ params: { accountId: member.accountId } }),
        `Reset the authenticator of ${nameOf(member)}`,
      )),
    }),
    // The dialog alone keeps the token, not the cache of the changes.
    gcTime: 0,
    onSuccess: onReset,
    onError: (error) => {
      if (isStepUpCancelled(error)) return;
      toasts.add({
        // With no answer the old one may be gone already: another reset gives a token all the same.
        title: 'No setup token came back',
        description: `${toUiError(error, client.authenticatorReset.route).message} Reset it again to get one.`,
        tone: 'error',
      });
    },
    onSettled: () => {
      onClose();
      reset.reset();
    },
  });
  return (
    <ConfirmDialog
      title={`Reset the authenticator of ${last === null ? 'this person' : nameOf(last)}?`}
      isOpen={open !== null}
      isPending={reset.isPending}
      confirm="Reset"
      destructive
      onConfirm={() => {
        if (open !== null) reset.mutate(open);
      }}
      onClose={onClose}
    >
      <p>
        For a lost phone with no recovery code left. They are signed out everywhere, and cannot sign
        in until they set up again with the token you get next.
      </p>
    </ConfirmDialog>
  );
}

// ---- The list ----

function GrantRow({
  member,
  grant,
  canChange,
  onAsk,
}: {
  member: StaffMember;
  grant: StaffGrant;
  canChange: boolean;
  onAsk: (asked: Asked) => void;
}) {
  const place = placeWords(grant.place);
  return (
    <li className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium wrap-anywhere">{place}</p>
        <p className="flex flex-wrap items-center gap-2 text-sm text-foreground-muted">
          <span>Last day {day(grant.lastDay)}</span>
          {grant.endsSoon ? (
            <Badge tone="warning" dot>
              Ends soon
            </Badge>
          ) : null}
        </p>
      </div>
      {canChange ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Change the last day of ${nameOf(member)} in ${place}`}
            onPress={() => {
              onAsk({ what: 'move', member, grant });
            }}
          >
            Change the last day
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Take away ${place} from ${nameOf(member)}`}
            onPress={() => {
              onAsk({ what: 'remove', member, grant });
            }}
          >
            Take away
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function MemberCard({
  member,
  index,
  onAsk,
}: {
  member: StaffMember;
  index: number;
  onAsk: (asked: Asked) => void;
}) {
  const canAppoint = useCan(identityPermissions.staffAppoint.name);
  const canReset = useCan(identityPermissions.authenticatorReset.name);
  const role = placeRoleOf(member);
  // Nobody changes their own roles or authenticator here (SR-037).
  const canChange = canAppoint && role !== null && !member.you;
  return (
    <Card
      title={nameOf(member)}
      index={index}
      aside={
        <span className="flex flex-wrap items-center gap-2">
          {member.you ? <Badge tone="info">You</Badge> : null}
          <Badge tone="neutral">{roleOf(member)}</Badge>
        </span>
      }
    >
      <p className="text-sm wrap-anywhere text-foreground-muted">
        {member.name === null ? '' : `${member.email}. `}Joined {at(member.joinedAt)}.
        {role === null || role.own === null ? '' : ` ${underRole(role.base)}.`}
      </p>
      {member.grants.length === 0 ? (
        <p className="border-t border-border pt-4 text-sm text-foreground-muted">
          No place now, so they cannot sign in.
          {role?.deleted === true
            ? ' Their role is deleted: to bring them back, invite them on another email.'
            : ''}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {member.grants.map((grant) => (
            <GrantRow
              key={grant.id}
              member={member}
              grant={grant}
              canChange={canChange}
              onAsk={onAsk}
            />
          ))}
        </ul>
      )}
      {member.you || (!(canChange && !role.deleted) && !canReset) ? null : (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {canChange && !role.deleted ? (
            <Button
              variant="secondary"
              size="sm"
              startIcon={<PlusIcon size={16} />}
              aria-label={`Give a place to ${nameOf(member)}`}
              onPress={() => {
                onAsk({ what: 'give', member, role });
              }}
            >
              Give a place
            </Button>
          ) : null}
          {canReset ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Reset the authenticator of ${nameOf(member)}`}
              onPress={() => {
                onAsk({ what: 'reset', member });
              }}
            >
              Reset the authenticator
            </Button>
          ) : null}
        </div>
      )}
    </Card>
  );
}

const findSchema = strictObject({
  find: string()
    .trim()
    .max(STAFF_FIND_MAX, `Use at most ${String(STAFF_FIND_MAX)} characters.`),
});

function FindForm({ find, onFind }: { find: string; onFind: (find: string) => void }) {
  const form = useZodForm(findSchema, { defaultValues: { find } });
  return (
    <Form
      form={form}
      aria-label="Find a person"
      onSubmit={(values) => {
        onFind(values.find);
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <FieldRow className="min-w-0 flex-1 basis-64">
          <TextFormField
            control={form.control}
            name="find"
            label="Name or email"
            type="search"
            autoComplete="off"
            maxLength={STAFF_FIND_MAX}
            startIcon={<SearchIcon size={20} />}
          />
        </FieldRow>
        <SubmitButton variant="secondary">Find</SubmitButton>
        {find === '' ? null : (
          <Button
            variant="ghost"
            onPress={() => {
              // This button goes with the filter: the keyboard stays with the search (DS-8.4). Before
              // the reset, which forgets the fields until they are drawn again.
              form.setFocus('find');
              form.reset({ find: '' });
              onFind('');
            }}
          >
            Show everyone
          </Button>
        )}
      </div>
    </Form>
  );
}

function StaffTab({
  part,
  role,
}: {
  part: RefObject<HTMLElement | null>;
  role: StaffAccountRole | SubRoleId | null;
}) {
  const client = useMasterClient();
  const { clock } = useStaffAuth();
  // One of the roles that Master made, from its card on the Roles tab: its name is there.
  const ownRole = role !== null && isSubRoleId(role) ? role : null;
  const made = useQuery({ ...client.subRoles.query(), enabled: ownRole !== null });
  const [find, setFind] = useState('');
  const [asked, setAsked] = useState<Asked | null>(null);
  const [token, setToken] = useState<SetupToken | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const filter = { ...(role === null ? {} : { role }), ...(find === '' ? {} : { find }) };
  const pages = useInfiniteQuery({
    // Its own key: a plain query of the same route keeps a page, not a list of pages.
    queryKey: [...client.staff.key({ query: filter }), 'pages'],
    queryFn: (context) =>
      client.staff(
        {
          query: {
            ...filter,
            ...(context.pageParam === null ? {} : { cursor: context.pageParam }),
          },
        },
        {
          signal: context.signal,
          background: isReadAgain(context),
        },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  });
  const focusAfterChange = useFocusAfterChange(pages.data);
  const staff = pages.data?.pages.flatMap((page) => page.staff) ?? [];
  const close = () => {
    setAsked(null);
  };
  return (
    <div className="flex flex-col gap-4">
      <Choices
        label="Roles"
        items={[
          { id: 'all', label: 'Everyone', href: '/staff', active: role === null },
          ...STAFF_ACCOUNT_ROLES.map((each) => ({
            id: each,
            label: ROLE_NAMES[each],
            href: `/staff?role=${each}`,
            active: each === role,
          })),
          ...(ownRole === null
            ? []
            : [
                {
                  id: ownRole,
                  label:
                    made.data?.subRoles.find(({ id }) => id === ownRole)?.name ?? 'Made by you',
                  href: `/staff?role=${ownRole}`,
                  active: true,
                },
              ]),
        ]}
      />
      <FindForm find={find} onFind={setFind} />
      {pages.isFetchNextPageError ? null : (
        <ReadProblem page={pages} route={client.staff.route} what="The staff" />
      )}
      {pages.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <p role="status" className="sr-only">
            Loading the staff
          </p>
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : pages.data === undefined ? null : staff.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
          {find === '' ? 'Nobody has this role yet.' : 'Nobody here has that name or email.'}
        </p>
      ) : (
        <div ref={list} className="grid items-start gap-4 lg:grid-cols-2">
          {staff.map((member, index) => (
            <MemberCard
              key={member.accountId}
              member={member}
              index={Math.min(index % 50, 12)}
              onAsk={setAsked}
            />
          ))}
        </div>
      )}
      {pages.isFetchNextPageError ? (
        <NextPageProblem pages={pages} route={client.staff.route} what="The next people" />
      ) : pages.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          isPending={pages.isFetchingNextPage}
          onPress={() => {
            // With the last page the button goes: on to the first person that came.
            focusAfterChange(() =>
              list.current?.children[staff.length]?.querySelector<HTMLElement>('button'),
            );
            void pages.fetchNextPage();
          }}
        >
          Load more
        </Button>
      ) : null}
      <FormDialog asked={asked} today={istDay(clock.now())} onClose={close} />
      <RemoveDialog
        asked={asked}
        focusAfter={part}
        readAgain={async () => {
          const again = await pages.refetch();
          return again.isSuccess ? again.data.pages.flatMap((page) => page.staff) : undefined;
        }}
        onSent={() => {
          focusAfterChange(() => part.current);
        }}
        onClose={close}
      />
      <ResetDialog asked={asked} onReset={setToken} onClose={close} />
      <TokenDialog
        token={token}
        onClose={() => {
          setToken(null);
        }}
      />
    </div>
  );
}

const VIEWS = Object.freeze({ people: 'People', invites: 'Invites', roles: 'Roles' });
type View = keyof typeof VIEWS;

/** The Staff page: the people with their roles in places, the invites, and the roles Master makes. */
export function Staff() {
  const client = useMasterClient();
  const readPageAgain = useReadPageAgain();
  const location = useLocation();
  const part = useRef<HTMLElement>(null);
  const search = new URLSearchParams(location.search);
  const asked = search.get('view');
  const view: View = asked === 'invites' || asked === 'roles' ? asked : 'people';
  const askedRole = search.get('role') ?? '';
  const role = isSubRoleId(askedRole)
    ? askedRole
    : (STAFF_ACCOUNT_ROLES.find((each) => each === askedRole) ?? null);
  const shown = { people: client.staff, invites: client.invites, roles: client.subRoles }[view];
  const isFetching = useIsFetching({ queryKey: shown.routeKey }) > 0;
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Staff
        </h1>
        <p className="text-foreground-muted">
          Who works here, their role and their places. Every change needs a fresh code and is kept
          in the audit trail.
        </p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choices
          label="Staff"
          items={[
            { id: 'people', label: VIEWS.people, href: '/staff', active: view === 'people' },
            ...(['invites', 'roles'] as const).map((each) => ({
              id: each,
              label: VIEWS[each],
              href: `/staff?view=${each}`,
              active: view === each,
            })),
          ]}
        />
        <IconButton
          variant="ghost"
          label="Refresh"
          icon={<RefreshIcon size={20} />}
          isPending={isFetching}
          onPress={() => void readPageAgain()}
        />
      </div>
      <section
        ref={part}
        aria-labelledby="staff-view"
        tabIndex={-1}
        className="flex flex-col gap-4 rounded-xl focus-visible:focus-ring"
      >
        <h2 id="staff-view" className="sr-only">
          {VIEWS[view]}
        </h2>
        {view === 'people' ? (
          <StaffTab part={part} role={role} />
        ) : view === 'invites' ? (
          <InvitesTab part={part} />
        ) : (
          <RolesTab part={part} />
        )}
      </section>
    </div>
  );
}

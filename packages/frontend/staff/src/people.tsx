import { Card, Choices, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  dayWords,
  isReadAgain,
  momentWords,
  NextPageProblem,
  useFocusAfterChange,
} from '@beautinique/frontend-areas';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Badge, Button, FieldRow, Skeleton } from '@beautinique/frontend-components';
import { Form, SubmitButton, TextFormField, useZodForm } from '@beautinique/frontend-forms';
import { PlusIcon, SearchIcon } from '@beautinique/frontend-icons';
import { formatDate, istDay } from '@beautinique/shared-clock';
import {
  identityPermissions,
  isNationalRole,
  isSubRoleId,
  STAFF_FIND_MAX,
  type StaffAccountRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { strictObject, string } from 'zod';

import { STAFF_PATH } from './address.ts';
import { FormDialog, RemoveDialog, type Asked } from './member-dialogs.tsx';
import {
  givenRoleOf,
  nameOf,
  placeWords,
  roleName,
  takenWords,
  type StaffGrant,
  type StaffMember,
} from './parts.ts';
import { useGivenRoles, useStaffClient } from './provider.tsx';
import { ROLE_NAMES, underRole } from './role-names.ts';

// The Staff page's people (D-545): who has a role here, with their places and last days. Each app
// shows whom the person may give a role, in their own area (D-547 rule 1); Master sees everyone.

/** The role in the corner of a person's card: Master's own has no place, so it is not a place's. */
const roleOf = (member: StaffMember): string => {
  const role = givenRoleOf(member);
  if (role !== null) return roleName(role);
  return member.role === null ? 'No role' : ROLE_NAMES[member.role];
};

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
          <span>Since {formatDate(new Date(grant.since))}</span>
          <span>Last day {dayWords(grant.lastDay)}</span>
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
            aria-label={`Take away ${takenWords(grant.place)} from ${nameOf(member)}`}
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
  action,
  onAsk,
}: {
  member: StaffMember;
  index: number;
  action: PeopleTabProps['action'];
  onAsk: (asked: Asked) => void;
}) {
  const canAppoint = useCan(identityPermissions.staffAppoint.name);
  const role = givenRoleOf(member);
  const isNational = role !== null && isNationalRole(role.base);
  // Nobody changes their own roles or authenticator here (SR-037).
  const canChange = canAppoint && role !== null && !member.you;
  // A role for all of India is given once: again only after it ended (D-553 rule 1).
  const canGive = canChange && !role.deleted && !(isNational && member.grants.length > 0);
  const own = member.you ? null : (action?.(member) ?? null);
  const isElsewhere = member.elsewhere === true;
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
        {member.name === null ? '' : `${member.email}. `}Joined {momentWords(member.joinedAt)}.
        {role === null || role.own === null ? '' : ` ${underRole(role.base)}.`}
      </p>
      {member.grants.length === 0 ? (
        <p className="border-t border-border pt-4 text-sm text-foreground-muted">
          {isElsewhere
            ? 'No place here now.'
            : `No ${isNational ? 'role' : 'place'} now, so they cannot sign in.`}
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
      {isElsewhere ? (
        // Where is not said: it is outside the person's own area (D-547 rule 1).
        <p className="border-t border-border pt-4 text-sm text-foreground-muted">
          Also works elsewhere.
        </p>
      ) : null}
      {!canGive && own === null ? null : (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {canGive ? (
            <Button
              variant="secondary"
              size="sm"
              startIcon={<PlusIcon size={16} />}
              aria-label={`Give ${isNational ? 'the role' : 'a place'} to ${nameOf(member)}`}
              onPress={() => {
                onAsk({ what: 'give', member, role });
              }}
            >
              {isNational ? 'Give the role again' : 'Give a place'}
            </Button>
          ) : null}
          {own}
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

export interface FindPeopleProps {
  /** What the list is found by now; `''` for everyone. */
  find: string;
  onFind: (find: string) => void;
  /** The form's name for a screen reader. @default 'Find a person' */
  label?: string;
}

/** The name or the email to find in a list of people: the staff's, or Master's list of the sellers. */
export function FindPeople({ find, onFind, label = 'Find a person' }: FindPeopleProps) {
  const form = useZodForm(findSchema, { defaultValues: { find } });
  return (
    <Form
      form={form}
      aria-label={label}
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

export interface PeopleTabProps {
  /** The tab itself: the focus comes here when a button goes with the change it made (DS-8.4). */
  part: RefObject<HTMLElement | null>;
  /** The role to look at, from the address; `null` for everyone. */
  role: StaffAccountRole | SubRoleId | null;
  /** The roles to choose from above the list. @default every role that the person may give */
  roles?: readonly StaffAccountRole[];
  /** What the app adds to the buttons of a person; never to the person's own card. */
  action?: (member: StaffMember) => ReactNode;
}

/** The roles above the list. One that Master made has its name from what the person may give. */
function RoleChoices({ role, roles }: Pick<PeopleTabProps, 'role' | 'roles'>) {
  const given = useGivenRoles().data;
  const made = given?.subRoles ?? [];
  const ofAddress = role !== null && isSubRoleId(role) ? role : null;
  const items = [
    ...(roles ?? given?.roles ?? []).map((id) => ({ id, label: ROLE_NAMES[id] })),
    // An app with a list of its own shows of these the one in the address alone.
    ...made
      .filter(({ id }) => roles === undefined || id === ofAddress)
      .map(({ id, name }) => ({ id, label: name })),
    ...(ofAddress === null || made.some(({ id }) => id === ofAddress)
      ? []
      : [{ id: ofAddress, label: 'This role' }]),
  ];
  // With one role alone there is nothing to choose.
  if (role === null && items.length < 2) return null;
  return (
    <Choices
      label="Roles"
      items={[
        { id: 'all', label: 'Everyone', href: STAFF_PATH, active: role === null },
        ...items.map(({ id, label }) => ({
          id,
          label,
          href: `${STAFF_PATH}?role=${id}`,
          active: id === role,
        })),
      ]}
    />
  );
}

const emptyWords = (role: PeopleTabProps['role'], find: string): string => {
  if (find !== '') return 'Nobody here has that name or email.';
  return role === null
    ? 'Nobody yet. Invite someone from the Invites tab.'
    : 'Nobody has this role yet.';
};

/** The People tab: everyone whose role the person may give, and whoever had one here before. */
export function PeopleTab({ part, role, roles, action }: PeopleTabProps) {
  const client = useStaffClient();
  const { clock } = useDashboardAuth();
  const [find, setFind] = useState('');
  const [asked, setAsked] = useState<Asked | null>(null);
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
      <RoleChoices role={role} {...(roles === undefined ? {} : { roles })} />
      <FindPeople find={find} onFind={setFind} />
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
          {emptyWords(role, find)}
        </p>
      ) : (
        <div ref={list} className="grid items-start gap-4 lg:grid-cols-2">
          {staff.map((member, index) => (
            <MemberCard
              key={member.accountId}
              member={member}
              index={Math.min(index % 50, 12)}
              action={action}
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
    </div>
  );
}

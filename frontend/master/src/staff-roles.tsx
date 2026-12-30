import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  ConfirmDialog,
  formatCount,
  LoadNewValues,
  useFocusAfterChange,
  useOpened,
  useSubmitChange,
} from '@beautinique/frontend-areas';
import { isStepUpCancelled, useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  Link,
  Radio,
  Skeleton,
} from '@beautinique/frontend-components';
import {
  CheckboxFormField,
  Form,
  FormError,
  RadioGroupFormField,
  SubmitButton,
  TextFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import { PlusIcon } from '@beautinique/frontend-icons';
import { ROLE_NAMES, underRole, useReadPageAgain } from '@beautinique/frontend-staff';
import {
  AREA_ROLES,
  identityPermissions,
  logisticsPermissions,
  LINK_LIKE,
  PERSON_NAME,
  SUB_ROLE_NAME,
  type AreaRole,
} from '@beautinique/shared-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type RefObject } from 'react';
import { useWatch, type Control } from 'react-hook-form';
import { array, boolean, enum as enumOf, strictObject, string, type output } from 'zod';

import type { MasterClient } from './client.ts';
import { useMasterClient } from './master.tsx';

// The Staff page's roles (D-017, D-546): Master makes a role under a role of an area, with a part of
// its work, and gives it by an invite. The server says what may be chosen, and refuses the rest
// (SR-037).

type SubRoles = Awaited<ReturnType<MasterClient['subRoles']>>;
type SubRole = SubRoles['subRoles'][number];

/** What a person of the role does, in the words of the pages of their app. */
const WORK: Readonly<Record<string, { label: string; description: string }>> = Object.freeze({
  [logisticsPermissions.hubManage.name]: {
    label: 'Keep the hub',
    description: 'Its name, address and phone, and who works in it.',
  },
  [logisticsPermissions.warehouseManage.name]: {
    label: 'Keep the main warehouse',
    description: 'Its name, address and phone, and who works in it.',
  },
  [logisticsPermissions.pincodeLook.name]: {
    label: 'Check the pincodes',
    description: 'Mark one as "Looks right", or "Look again".',
  },
  [logisticsPermissions.legalManage.name]: {
    label: 'Keep the legal checklist',
    description: "The state's page, with what is asked before it works for real.",
  },
});
/** One that a newer server offers is said by its own name, which is better than nothing. */
const workOf = (permission: string) => WORK[permission] ?? { label: permission, description: '' };

/** Where a role under each role of an area works. */
const BASE_HINTS: Readonly<Record<AreaRole, string>> = Object.freeze({
  stateAdmin: 'In a state, in the Super Admin app.',
  superAdmin: 'In a district, in the Super Admin app.',
  admin: 'In a sub-district, in the Admin app.',
});

const peopleWords = (count: number) => (count === 1 ? '1 person' : `${formatCount(count)} people`);
const inviteWords = (count: number) => (count === 1 ? '1 invite' : `${formatCount(count)} invites`);

const roleSchema = strictObject({
  name: string()
    .trim()
    .min(SUB_ROLE_NAME.min, 'Write a name for the role.')
    .max(SUB_ROLE_NAME.max, `The name is ${String(SUB_ROLE_NAME.max)} characters or less.`)
    .regex(PERSON_NAME.letters, 'Type the name again: a hidden character came with it.')
    .regex(/[\p{L}\p{N}]/u, 'A name has a letter or a number.')
    .refine((name) => !LINK_LIKE.test(name), 'A name cannot have a link in it.'),
  base: enumOf(AREA_ROLES, 'Choose the role it is under.'),
  work: array(strictObject({ permission: string(), on: boolean() })),
});
type RoleValues = output<typeof roleSchema>;

/** A box for each permission that a role under this one may have, ticked for those it has. */
const boxesOf = (choices: readonly string[], has: readonly string[]): RoleValues['work'] =>
  choices.map((permission) => ({ permission, on: has.includes(permission) }));
const chosenOf = ({ work }: RoleValues): string[] =>
  work.filter(({ on }) => on).map(({ permission }) => permission);

function NameField({ control }: { control: Control<RoleValues, unknown, RoleValues> }) {
  return (
    <TextFormField
      control={control}
      name="name"
      label="Name of the role"
      autoComplete="off"
      maxLength={SUB_ROLE_NAME.max}
      description='As the staff list shows it, such as "Pincode checker".'
      isRequired
    />
  );
}

function WorkFields({ control }: { control: Control<RoleValues, unknown, RoleValues> }) {
  const work = useWatch({ control, name: 'work' });
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 font-medium">Their work</legend>
      <p className="text-sm text-foreground-muted">
        Everyone with the role sees the pages of their area and keeps their own account. Tick what
        else they do.
      </p>
      {work.map(({ permission }, index) => {
        const { label, description } = workOf(permission);
        const at = String(index) as `${number}`;
        return (
          <CheckboxFormField
            key={permission}
            control={control}
            name={`work.${at}.on`}
            {...(description === '' ? {} : { description })}
          >
            {label}
          </CheckboxFormField>
        );
      })}
    </fieldset>
  );
}

function CreateForm({ choices }: { choices: SubRoles['choices'] }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  const submitChange = useSubmitChange();
  const empty = { name: '', base: 'admin' as const, work: boxesOf(choices.admin, []) };
  const form = useZodForm(roleSchema, { defaultValues: empty });
  const base = useWatch({ control: form.control, name: 'base' });
  // A role under another one has another part to choose from.
  useEffect(() => {
    form.setValue('work', boxesOf(choices[base], []));
  }, [form, base, choices]);
  return (
    <Form
      form={form}
      aria-label="Make a role"
      onSubmit={(values) =>
        submitChange(
          form,
          client.subRoleCreate.route,
          () => undefined,
          async () => {
            const made = await stepUp.run(
              () =>
                client.subRoleCreate({
                  body: { name: values.name, base: values.base, permissions: chosenOf(values) },
                }),
              `Make the role ${values.name}`,
            );
            form.reset(empty);
            toasts.add({
              title: `The role ${made.name} is made`,
              description: 'Give it to someone from the Invites tab.',
              tone: 'success',
            });
            await readPageAgain();
          },
        )
      }
    >
      <FormError />
      <NameField control={form.control} />
      <RadioGroupFormField control={form.control} name="base" label="Under" look="cards">
        {AREA_ROLES.map((role) => (
          <Radio key={role} value={role} description={BASE_HINTS[role]}>
            {ROLE_NAMES[role]}
          </Radio>
        ))}
      </RadioGroupFormField>
      <WorkFields control={form.control} />
      <SubmitButton variant="primary" className="self-start" startIcon={<PlusIcon size={20} />}>
        Make the role
      </SubmitButton>
    </Form>
  );
}

/** Before a change is saved: who it is for (D-546 rule 4). */
function WhoHasIt({ role }: { role: SubRole }) {
  if (role.people === 0 && role.invites === 0) {
    return <p className="text-sm text-foreground-muted">Nobody has this role now.</p>;
  }
  return (
    <Alert
      tone="info"
      title={
        role.people === 0
          ? 'Nobody has this role now'
          : `${peopleWords(role.people)} ${role.people === 1 ? 'has' : 'have'} this role`
      }
    >
      {role.people === 0 ? '' : 'The change is theirs at once, from their next step. '}
      {role.invites === 0
        ? ''
        : `${inviteWords(role.invites)} to it ${role.invites === 1 ? 'waits' : 'wait'}: who accepts gets the role as it is then.`}
    </Alert>
  );
}

function ChangeForm({
  role,
  choices,
  onSending,
  onDone,
}: {
  role: SubRole;
  choices: SubRoles['choices'];
  onSending: (isSending: boolean) => void;
  onDone: () => void;
}) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const queryClient = useQueryClient();
  const readPageAgain = useReadPageAgain();
  const submitChange = useSubmitChange();
  const valuesOf = (now: SubRole): RoleValues => ({
    name: now.name,
    base: now.base,
    work: boxesOf(choices[now.base], now.permissions),
  });
  const form = useZodForm(roleSchema, { defaultValues: valuesOf(role) });
  const opened = useOpened({
    form,
    record: role,
    changeOf: (now) => now.updatedAt,
    valuesOf,
    first: 'name',
    readAgain: () => queryClient.invalidateQueries({ queryKey: client.subRoles.routeKey }),
  });
  return (
    <Form
      form={form}
      aria-label={`Change the role ${role.name}`}
      onSubmit={(values) =>
        submitChange(form, client.subRoleChange.route, onSending, async () => {
          const changed = await opened.send((seen) =>
            stepUp.run(
              () =>
                client.subRoleChange({
                  params: { subRoleId: role.id },
                  body: {
                    name: values.name,
                    permissions: chosenOf(values),
                    seen: seen ?? role.updatedAt,
                  },
                }),
              `Change the role ${role.name}`,
            ),
          );
          toasts.add({ title: `The role ${changed.name} is changed`, tone: 'success' });
          await readPageAgain();
          onDone();
        })
      }
    >
      <FormError />
      <LoadNewValues load={opened.load} />
      <NameField control={form.control} />
      <WorkFields control={form.control} />
      <WhoHasIt role={role} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant="primary">Change</SubmitButton>
      </div>
    </Form>
  );
}

/** What a dialog of the list is open for; one is open at a time. */
interface Asked {
  what: 'change' | 'delete';
  id: string;
}

/** The role that a dialog is for: the last one stays on it while it leaves. */
function useAsked(asked: Asked | null, what: Asked['what'], roles: readonly SubRole[]) {
  const open = asked?.what === what ? (roles.find((role) => role.id === asked.id) ?? null) : null;
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  return { open, last: open ?? last };
}

function ChangeDialog({
  asked,
  page,
  onClose,
}: {
  asked: Asked | null;
  page: SubRoles;
  onClose: () => void;
}) {
  const { open, last } = useAsked(asked, 'change', page.subRoles);
  const [isSending, setSending] = useState(false);
  return (
    <Dialog
      title={last === null ? '' : `Change ${last.name}`}
      description={last === null ? undefined : `${underRole(last.base)}. ${BASE_HINTS[last.base]}`}
      isOpen={open !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isSending) onClose();
      }}
    >
      {last === null ? null : (
        <ChangeForm
          key={last.id}
          role={last}
          choices={page.choices}
          onSending={setSending}
          onDone={onClose}
        />
      )}
    </Dialog>
  );
}

function DeleteDialog({
  asked,
  page,
  focusAfter,
  readAgain,
  onSent,
  onClose,
}: {
  asked: Asked | null;
  page: SubRoles;
  focusAfter: RefObject<HTMLElement | null>;
  readAgain: () => Promise<readonly SubRole[] | undefined>;
  onSent: () => void;
  onClose: () => void;
}) {
  const { open, last } = useAsked(asked, 'delete', page.subRoles);
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  const deleted = (what: SubRole) => {
    toasts.add({ title: `The role ${what.name} is deleted`, tone: 'success' });
  };
  const remove = useMutation({
    mutationFn: (what: SubRole) =>
      stepUp.run(
        () => client.subRoleRemove({ params: { subRoleId: what.id } }),
        `Delete the role ${what.name}`,
      ),
    onSuccess: (_answer, what) => {
      deleted(what);
    },
    onError: async (error, what) => {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.subRoleRemove.route);
      const went = await outcomeOf(
        failure,
        readAgain,
        (roles) => !roles.some(({ id }) => id === what.id),
      );
      if (went === 'done') {
        deleted(what);
        return;
      }
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it was deleted' : 'Not deleted',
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
  const before = last?.peopleBefore ?? 0;
  return (
    <ConfirmDialog
      title={`Delete ${last?.name ?? 'this role'}?`}
      isOpen={open !== null}
      focusAfter={focusAfter}
      isPending={remove.isPending}
      confirm="Delete"
      destructive
      onConfirm={() => {
        if (open !== null) remove.mutate(open);
      }}
      onClose={onClose}
    >
      <p>Nobody has it now, and it cannot be brought back.</p>
      {before === 0 ? null : (
        <p>
          {peopleWords(before)} had it before. An account keeps its one role, so{' '}
          {before === 1 ? 'they get' : 'they all get'} no other place: to bring someone back, invite
          them on another email.
        </p>
      )}
    </ConfirmDialog>
  );
}

function RoleCard({
  role,
  index,
  canManage,
  onAsk,
}: {
  role: SubRole;
  index: number;
  canManage: boolean;
  onAsk: (asked: Asked) => void;
}) {
  const inUse = role.people > 0 || role.invites > 0;
  return (
    <Card
      title={role.name}
      index={Math.min(index, 12)}
      aside={<Badge tone="neutral">{underRole(role.base)}</Badge>}
    >
      <p className="text-sm text-foreground-muted">{BASE_HINTS[role.base]}</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-foreground-muted">Work</dt>
        <dd>
          {role.permissions.length === 0
            ? 'Only looks at the area'
            : role.permissions.map((permission) => workOf(permission).label).join(', ')}
        </dd>
        <dt className="text-foreground-muted">Has it now</dt>
        <dd>
          {role.people === 0 ? (
            'Nobody'
          ) : (
            <Link href={`/staff?role=${role.id}`}>{peopleWords(role.people)}</Link>
          )}
        </dd>
        {role.invites === 0 ? null : (
          <>
            <dt className="text-foreground-muted">Waiting</dt>
            <dd>
              <Link href="/staff?view=invites">{inviteWords(role.invites)}</Link>
            </dd>
          </>
        )}
      </dl>
      {canManage ? (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Change ${role.name}`}
              onPress={() => {
                onAsk({ what: 'change', id: role.id });
              }}
            >
              Change
            </Button>
            {inUse ? null : (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete ${role.name}`}
                onPress={() => {
                  onAsk({ what: 'delete', id: role.id });
                }}
              >
                Delete
              </Button>
            )}
          </div>
          {inUse ? (
            <p className="text-sm text-foreground-muted">
              It can be deleted once nobody has it and no invite to it waits.
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

/** The Roles tab: a new role, and those that Master made. */
export function RolesTab({ part }: { part: RefObject<HTMLElement | null> }) {
  const client = useMasterClient();
  const canManage = useCan(identityPermissions.subRoleManage.name);
  const list = useQuery(client.subRoles.query());
  const focusAfterChange = useFocusAfterChange(list.data);
  const [asked, setAsked] = useState<Asked | null>(null);
  const close = () => {
    setAsked(null);
  };
  return (
    <div className="flex flex-col gap-4">
      <ReadProblem page={list} route={client.subRoles.route} what="The roles" />
      {list.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <p role="status" className="sr-only">
            Loading the roles
          </p>
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : list.data === undefined ? null : (
        <>
          {canManage ? (
            <Card title="Make a role" index={0}>
              <p className="text-sm text-foreground-muted">
                A part of what an Admin, a Super Admin or a State Admin does. Turning places on or
                off and giving roles to others are never in it.
              </p>
              <CreateForm choices={list.data.choices} />
            </Card>
          ) : null}
          {list.data.subRoles.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
              You have made no role yet.
            </p>
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {list.data.subRoles.map((role, index) => (
                <RoleCard
                  key={role.id}
                  role={role}
                  index={index + 1}
                  canManage={canManage}
                  onAsk={setAsked}
                />
              ))}
            </div>
          )}
          <ChangeDialog asked={asked} page={list.data} onClose={close} />
          <DeleteDialog
            asked={asked}
            page={list.data}
            focusAfter={part}
            readAgain={async () => {
              const again = await list.refetch();
              return again.isSuccess ? again.data.subRoles : undefined;
            }}
            onSent={() => {
              focusAfterChange(() => part.current);
            }}
            onClose={close}
          />
        </>
      )}
    </div>
  );
}

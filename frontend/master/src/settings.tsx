import { toUiError } from '@beautinique/frontend-api-client';
import { Card, Choices, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  isStepUpCancelled,
  useStaffAuth,
  useStaffSession,
  useStepUp,
} from '@beautinique/frontend-auth-ui';
import { usePermissions } from '@beautinique/frontend-authz';
import {
  Badge,
  Button,
  Dialog,
  FieldRow,
  IconButton,
  Skeleton,
  TextArea,
  TextField,
} from '@beautinique/frontend-components';
import {
  Form,
  FormError,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { RefreshIcon } from '@beautinique/frontend-icons';
import {
  AUDIT_REASON_MAX,
  AUDIT_REASON_MIN,
  SETTINGS_SERVICES,
  SETTINGS_CHANGE_PERMISSIONS,
  type PermissionName,
} from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useController, type Control } from 'react-hook-form';
import { useLocation } from 'react-router';
import { strictObject, string } from 'zod';

import { who } from './audit-views.ts';
import type { MasterClient } from './client.ts';
import { at, serviceName } from './format.ts';
import { useMasterClient } from './master.tsx';
import {
  fieldBounds,
  fieldHint,
  fieldText,
  digitsOf,
  groupsOf,
  rangeWords,
  scaleOf,
  valueWords,
} from './setting-values.ts';

// The Settings page (D-522): each service's settings from the service that keeps them, a tab each,
// changed with a reason and a fresh code; and the gateway's, which change only with a release.

type SettingsPage = Awaited<ReturnType<MasterClient['settings']>>;
type ServicePart = SettingsPage['services'][number];
type SettingRow = Extract<ServicePart, { state: 'answered' }>['settings'][number];
type ReleaseSetting = SettingsPage['release'][number];

/** The tab of the gateway's settings, after the services'. */
const GATEWAY_TAB = 'gateway';

/** The permission that changes a service's settings; a service not here shows no "Change". */
const CHANGE_PERMISSIONS: ReadonlyMap<string, PermissionName> = new Map(
  Object.entries(SETTINGS_CHANGE_PERMISSIONS).map(([service, permission]) => [
    service,
    permission.name,
  ]),
);

const reasonField = string()
  .trim()
  .min(AUDIT_REASON_MIN, `Write the reason in ${String(AUDIT_REASON_MIN)} characters or more.`)
  .max(AUDIT_REASON_MAX, `The reason is ${String(AUDIT_REASON_MAX)} characters or less.`);

/** The dialog's checks, with the bounds of its setting in the field's unit. */
function changeSchema(setting: SettingRow) {
  const { min, max } = fieldBounds(setting);
  return strictObject({
    value: string()
      .trim()
      .min(1, 'Write the new value.')
      .regex(/^\d+$/, 'Write a whole number, like 10.')
      .refine(
        (text) => Number(text) >= min && Number(text) <= max,
        `Write a number ${rangeWords(setting)}.`,
      ),
    reason: reasonField,
  });
}

/** Why it changes: kept with the change in the audit trail (SR-043), with its count. */
function ReasonField({
  control,
}: {
  control: Control<{ value: string; reason: string }, unknown, { value: string; reason: string }>;
}) {
  const { field, fieldState } = useController({ control, name: 'reason' });
  return (
    <TextArea
      label="Reason"
      description="Why you change it. It is kept with your name and both values in the audit trail."
      maxLength={AUDIT_REASON_MAX}
      name={field.name}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      textAreaRef={field.ref}
      isRequired
      {...(fieldState.error?.message === undefined
        ? {}
        : { errorMessage: fieldState.error.message })}
    />
  );
}

/**
 * The new value: a whole number, so the field takes digits only. No length limit: the browser would
 * cut a paste like "10,000" before its comma goes, and a number past the highest gets its error.
 */
function ValueField({
  control,
  setting,
}: {
  control: Control<{ value: string; reason: string }, unknown, { value: string; reason: string }>;
  setting: SettingRow;
}) {
  const { field, fieldState } = useController({ control, name: 'value' });
  return (
    <TextField
      label="New value"
      description={fieldHint(setting)}
      inputMode="numeric"
      autoComplete="off"
      name={field.name}
      value={field.value}
      onChange={(text) => {
        field.onChange(digitsOf(text));
      }}
      onBlur={field.onBlur}
      inputRef={field.ref}
      isRequired
      {...(fieldState.error?.message === undefined
        ? {}
        : { errorMessage: fieldState.error.message })}
    />
  );
}

/** The dialog's form: the new value or the default, the reason, then a fresh code. */
function ChangeForm({
  setting,
  onDone,
  onSending,
}: {
  setting: SettingRow;
  onDone: () => void;
  onSending: (isSending: boolean) => void;
}) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const form = useZodForm(changeSchema(setting), {
    defaultValues: { value: fieldText(setting.unit, setting.value), reason: '' },
  });
  const [toDefault, setToDefault] = useState(false);

  async function send(value: number | null, reason: string) {
    onSending(true);
    try {
      const state = await stepUp.run(
        () => client.setSetting({ params: { key: setting.key }, body: { value, reason } }),
        `Change “${setting.title}”`,
      );
      toasts.add({
        title: value === null ? 'Back to its default' : 'Setting changed',
        description: `${setting.title}: ${valueWords(state.unit, state.value)}.`,
        tone: 'success',
      });
      await queryClient.invalidateQueries({ queryKey: client.settings.routeKey });
      onDone();
    } catch (error) {
      // No code given (Cancel, Escape, a tap outside the dialog): nothing was sent, and the form
      // stays as it was, with no message.
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.setSetting.route);
      applyServerErrors(form, {
        message: failure.message,
        fieldErrors: failure.fieldErrors,
        requestId: failure.requestId ?? null,
      });
    } finally {
      onSending(false);
    }
  }

  const busy = form.formState.isSubmitting || toDefault;
  return (
    <Form
      form={form}
      aria-label={`Change ${setting.title}`}
      onSubmit={async ({ value, reason }) => {
        await send(Number(value) * scaleOf(setting.unit), reason);
      }}
    >
      <FormError />
      <FieldRow>
        <ValueField control={form.control} setting={setting} />
      </FieldRow>
      <ReasonField control={form.control} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={busy}>
          Cancel
        </Button>
        {setting.source === 'default' ? null : (
          <Button
            variant="secondary"
            isPending={toDefault}
            isDisabled={form.formState.isSubmitting}
            onPress={() => {
              void (async () => {
                if (!(await form.trigger('reason'))) return;
                setToDefault(true);
                await send(null, form.getValues('reason').trim());
                setToDefault(false);
              })();
            }}
          >
            Use the default
          </Button>
        )}
        <SubmitButton variant="primary" isDisabled={toDefault}>
          Change
        </SubmitButton>
      </div>
    </Form>
  );
}

function ChangeDialog({ setting, onClose }: { setting: SettingRow | null; onClose: () => void }) {
  // The last setting stays on the dialog while it leaves.
  const [last, setLast] = useState(setting);
  if (setting !== null && setting !== last) setLast(setting);
  // While a change is on its way the dialog stays: a failure must find its form.
  const [isSending, setSending] = useState(false);
  return (
    <Dialog
      title={last?.title ?? 'Change the setting'}
      description={
        last === null
          ? undefined
          : `Now ${valueWords(last.unit, last.value)}. Its default is ${valueWords(last.unit, last.defaultValue)}.`
      }
      isOpen={setting !== null}
      onOpenChange={(open) => {
        if (!open && !isSending) onClose();
      }}
    >
      {last === null ? null : (
        <ChangeForm key={last.key} setting={last} onDone={onClose} onSending={setSending} />
      )}
    </Dialog>
  );
}

/** One setting: its name and what it does, its value now, its default if not that, its last change. */
function SettingItem({
  setting,
  canChange,
  onChange,
}: {
  setting: SettingRow;
  canChange: boolean;
  onChange: (setting: SettingRow) => void;
}) {
  const self = useStaffSession().session.accountId;
  return (
    // On a phone each setting is a card of its own; wider, a row of its group (D-522 rule 4).
    <li className="flex flex-col gap-3 rounded-lg border border-border p-4 md:grid md:grid-cols-[minmax(0,1fr)_minmax(9rem,auto)_auto] md:items-center md:gap-6 md:rounded-none md:border-0 md:border-t md:px-0 md:py-4 md:first:border-t-0 md:first:pt-0">
      <div className="flex min-w-0 flex-col gap-1">
        <h4 className="font-medium">{setting.title}</h4>
        <p className="text-sm text-foreground-muted">{setting.description}</p>
        <p className="text-xs text-foreground-muted">
          {setting.changedAt === null
            ? 'Never changed'
            : `Last change ${at(setting.changedAt)} by ${who(setting.changedBy, self, 'an account')}`}
        </p>
      </div>
      <div className="flex flex-col gap-1 md:items-end md:text-end">
        <p className="text-lg font-semibold tabular-nums">
          <span className="sr-only">Now </span>
          {valueWords(setting.unit, setting.value)}
        </p>
        {setting.source === 'fallback' ? (
          <Badge tone="warning" dot>
            Kept value did not fit: default in use
          </Badge>
        ) : setting.value === setting.defaultValue ? null : (
          <p className="text-xs text-foreground-muted tabular-nums">
            Default {valueWords(setting.unit, setting.defaultValue)}
          </p>
        )}
      </div>
      {canChange ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start md:self-center"
          aria-label={`Change ${setting.title}`}
          onPress={() => {
            onChange(setting);
          }}
        >
          Change
        </Button>
      ) : null}
    </li>
  );
}

/** One service's settings, group by group; or that it did not answer. */
function SettingGroups({
  part,
  onChange,
}: {
  part: ServicePart;
  onChange: (setting: SettingRow) => void;
}) {
  const permissions = usePermissions();
  const name = serviceName(part.service);
  if (part.state === 'not_answering') {
    return (
      <Card
        id={`settings-${part.service}`}
        title={name}
        index={0}
        aside={
          <Badge tone="error" dot>
            Not answering
          </Badge>
        }
      >
        <p className="text-sm text-foreground-muted">
          {name} did not answer within 5 seconds, so its settings cannot be read or changed now.
          Refresh to ask again.
        </p>
      </Card>
    );
  }
  if (part.settings.length === 0) {
    return <p className="text-sm text-foreground-muted">{name} has no settings to change.</p>;
  }
  const permission = CHANGE_PERMISSIONS.get(part.service);
  const canChange = permission !== undefined && permissions.can(permission);
  return groupsOf(part.settings).map(([group, settings], index) => (
    <Card key={group} id={`settings-${part.service}-${String(index)}`} title={group} index={index}>
      <ul className="flex flex-col gap-3 md:gap-0">
        {settings.map((setting) => (
          <SettingItem
            key={setting.key}
            setting={setting}
            canChange={canChange}
            onChange={onChange}
          />
        ))}
      </ul>
    </Card>
  ));
}

/**
 * One service's settings and the dialog that changes one. The dialog stands apart from the
 * settings: it keeps what is typed when the service does not answer the next read.
 */
function ServiceSettings({ part }: { part: ServicePart }) {
  const [changing, setChanging] = useState<SettingRow | null>(null);
  return (
    <>
      <SettingGroups part={part} onChange={setChanging} />
      <ChangeDialog
        setting={changing}
        onClose={() => {
          setChanging(null);
        }}
      />
    </>
  );
}

/** The gateway's settings: read here, changed only with a release (D-522 rule 2). */
function ReleaseSettings({ release }: { release: readonly ReleaseSetting[] }) {
  return (
    <>
      <p className="text-sm text-foreground-muted">
        The gateway keeps these in its code: they change only with a new release.
      </p>
      {groupsOf(release).map(([group, settings], index) => (
        <Card key={group} id={`settings-gateway-${String(index)}`} title={group} index={index}>
          <ul className="flex flex-col gap-5">
            {settings.map((setting) => (
              <li key={setting.key} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-medium">{setting.title}</h4>
                  <Badge tone="neutral">Changes with a release</Badge>
                </div>
                <p className="text-sm text-foreground-muted">{setting.description}</p>
                <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
                  {setting.lines.map((line) => (
                    <div
                      key={line.label}
                      className="flex justify-between gap-4 border-b border-border py-1.5"
                    >
                      <dt className="text-foreground-muted">{line.label}</dt>
                      <dd className="font-medium tabular-nums">{line.value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}

function SettingsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        Loading the settings
      </p>
      {['a', 'b'].map((key) => (
        <Skeleton key={key} shape="block" className="h-48 w-full" />
      ))}
    </div>
  );
}

/** The Settings page: a tab for each service that keeps settings, and the gateway's last. */
export function Settings() {
  const client = useMasterClient();
  const queryClient = useQueryClient();
  const location = useLocation();
  const page = useQuery(client.settings.query());
  const refresh = () => queryClient.invalidateQueries({ queryKey: client.settings.routeKey });
  const services = page.data?.services.map((part) => part.service) ?? SETTINGS_SERVICES;
  const tabs = [...services, GATEWAY_TAB];
  const asked = new URLSearchParams(location.search).get('view');
  const tab = tabs.find((each) => each === asked) ?? tabs[0] ?? GATEWAY_TAB;
  const part = page.data?.services.find((each) => each.service === tab);
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Settings
        </h1>
        <p className="text-foreground-muted">
          The numbers each service runs on, kept by the service itself. A change takes effect
          without a release, needs a reason and a fresh code, and is kept in the audit trail.
        </p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choices
          label="Settings"
          items={tabs.map((each) => ({
            id: each,
            label: serviceName(each),
            href: `/settings?view=${each}`,
            active: each === tab,
          }))}
        />
        <div className="flex items-center gap-2 text-sm text-foreground-muted">
          {page.data === undefined ? null : <span>As of {at(page.data.at)}</span>}
          <IconButton
            variant="ghost"
            label="Refresh"
            icon={<RefreshIcon size={20} />}
            isPending={page.isFetching}
            onPress={() => void refresh()}
          />
        </div>
      </div>
      <section aria-labelledby="settings-tab" className="flex flex-col gap-4">
        <h2 id="settings-tab" className="sr-only">
          {serviceName(tab)}
        </h2>
        <ReadProblem page={page} route={client.settings.route} what="The settings" />
        {page.isPending ? (
          <SettingsSkeleton />
        ) : page.data === undefined ? null : tab === GATEWAY_TAB ? (
          <ReleaseSettings release={page.data.release} />
        ) : part === undefined ? null : (
          <ServiceSettings key={tab} part={part} />
        )}
      </section>
    </div>
  );
}

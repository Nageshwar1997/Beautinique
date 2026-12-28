import { NO_WORD_KINDS, toUiError } from '@beautinique/frontend-api-client';
import { isStepUpCancelled } from '@beautinique/frontend-auth-ui';
import { Badge, Link, TextArea } from '@beautinique/frontend-components';
import { applyServerErrors } from '@beautinique/frontend-forms';
import { SuccessIcon, WarningIcon } from '@beautinique/frontend-icons';
import { formatDate, formatTime } from '@beautinique/shared-clock';
import {
  AREA_REASON_MAX,
  AREA_REASON_MIN,
  STAFF_ROLE_LABELS,
  type AreaGap,
  type AreaSwitch,
  type OpenWork,
  type StaffRole,
} from '@beautinique/shared-contracts';
import { useQueryClient } from '@tanstack/react-query';
import {
  useController,
  type Control,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from 'react-hook-form';
import { string } from 'zod';

import { formatCount } from './count.ts';

// What the pages of the areas share (D-534, D-537): the badges, what a place lacks in words, the
// reason of a change, and how a change's failure reaches its form.

/** A switch as it stands: "Closing" while it is off for new orders and not off for good (D-541). */
export function SwitchBadge({ its }: { its: AreaSwitch }) {
  if (its.closing !== null) {
    return (
      <Badge tone="warning" dot>
        Closing
      </Badge>
    );
  }
  return (
    <Badge tone={its.on ? 'info' : 'neutral'} dot>
      {its.on ? 'On' : 'Off'}
    </Badge>
  );
}

export function LiveBadge({ live }: { live: boolean }) {
  return (
    <Badge tone={live ? 'success' : 'neutral'} dot>
      {live ? 'Live' : 'Not live'}
    </Badge>
  );
}

/** "1 of 36": how many of a place's parts are on. */
export const ofWords = (part: number, whole: number) => `${String(part)} of ${String(whole)}`;

/** "1 pincode" or "12 pincodes". */
export const pincodeCount = (count: number) =>
  count === 1 ? '1 pincode' : `${formatCount(count)} pincodes`;

/** "12 pincodes need a look". */
export const toLookWords = (count: number) =>
  `${pincodeCount(count)} ${count === 1 ? 'needs' : 'need'} a look`;

/** "14 Dec 2026, 9:30 am" for an ISO instant. */
export function momentWords(iso: string): string {
  const instant = new Date(iso);
  return `${formatDate(instant)}, ${formatTime(instant)}`;
}

/** A switch's last change: "21 Dec 2026, 11:30 am, You", or "Never changed" (D-537 rule 4). */
export function lastChange(
  change: Pick<AreaSwitch, 'changedAt' | 'changedBy'>,
  self: string,
): string {
  if (change.changedAt === null) return 'Never changed';
  const who = change.changedBy === self ? 'You' : 'an account';
  return `${momentWords(change.changedAt)}, ${who}`;
}

const countOf = (count: number, one: string) =>
  `${formatCount(count)} ${one}${count === 1 ? '' : 's'}`;

/** What is open in a place: "2 orders and 1 return are still open here." */
export function openWords({ orders, returns }: OpenWork): string {
  if (orders + returns === 0) return 'No open orders or returns here.';
  const parts = [
    ...(orders === 0 ? [] : [countOf(orders, 'order')]),
    ...(returns === 0 ? [] : [countOf(returns, 'return')]),
  ];
  return `${parts.join(' and ')} ${orders + returns === 1 ? 'is' : 'are'} still open here.`;
}

/** A role a place has fewer of than the staff list asks for. */
export interface StaffShort {
  role: StaffRole;
  has: number;
  asked: number;
}

/** One thing a place lacks, in words, with its gap. */
export interface GapLine {
  gap: AreaGap;
  text: string;
}

/** What a place lacks: of a sub-district, or of a district with its warehouse's `short`. */
export interface Lacking {
  gaps: readonly AreaGap[];
  short?: readonly StaffShort[];
  pincodesToLook?: number;
}

/** What a place lacks to go on, in words: "Delivery Partner 1/2" (D-022, D-531 rule 7). */
export function gapLines({ gaps, short = [], pincodesToLook = 0 }: Lacking): GapLine[] {
  const roles = short
    .map(({ role, has, asked }) => `${STAFF_ROLE_LABELS[role]} ${String(has)}/${String(asked)}`)
    .join(', ');
  const ofRoles = roles === '' ? '' : `: ${roles}`;
  const words: Readonly<Record<AreaGap, string>> = {
    retired: 'Not in the last location import',
    noHub: 'No hub yet',
    hubStaffShort: `Its hub's staff list is short${ofRoles}`,
    noWarehouse: 'No main warehouse yet',
    warehouseStaffShort: `The warehouse's staff list is short${ofRoles}`,
    noSubDistrictOn: 'No sub-district is on',
    noDistrictOn: 'No district is on',
    pincodesToLook: toLookWords(pincodesToLook),
  };
  return gaps.map((gap) => ({ gap, text: words[gap] }));
}

export interface ReadinessProps {
  lacks: readonly GapLine[];
  /** Its switch now: on, it only warns (D-022). */
  isOn: boolean;
  /** Said when nothing is missing. */
  ready: string;
  /** Where each gap is put right, for those the page has a way to. */
  hrefs?: Partial<Record<AreaGap, string>>;
}

/** What stands between a place and going live, each with its way out where the page has one. */
export function Readiness({ lacks, isOn, ready, hrefs = {} }: ReadinessProps) {
  if (lacks.length === 0) {
    return (
      <p className="flex items-start gap-2 text-sm">
        <SuccessIcon size={20} className="shrink-0 text-success-subtle-foreground" />
        {ready}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className={isOn ? 'text-warning-subtle-foreground' : 'text-foreground-muted'}>
        {isOn ? 'It stays on, but it falls short:' : 'Before it can be turned on:'}
      </p>
      <ul className="flex flex-col gap-1.5">
        {lacks.map(({ gap, text }) => {
          const href = hrefs[gap];
          return (
            <li key={gap} className="flex items-start gap-2">
              <WarningIcon size={20} className="shrink-0 text-warning-subtle-foreground" />
              {href === undefined ? <span>{text}</span> : <Link href={href}>{text}</Link>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Why a change is made (AC-ADMIN-5): the limits of the contract, in the person's words. */
export const reasonField = string()
  .trim()
  .min(AREA_REASON_MIN, `Write the reason in ${String(AREA_REASON_MIN)} characters or more.`)
  .max(AREA_REASON_MAX, `The reason is ${String(AREA_REASON_MAX)} characters or less.`);

/** The reason of a change, kept with it in the audit trail. */
export function ReasonField<T extends FieldValues & { reason: string }>({
  control,
  description,
  autoFocus = false,
  describedBy,
}: {
  control: Control<T, unknown, T>;
  description: string;
  /** The one field its dialog asks for: the dialog opens on it (DS-6.11). */
  autoFocus?: boolean;
  /**
   * The id of what stands above it, such as what the change does now: with the focus on the field
   * from the start, a screen reader says it with the field, or it would be passed over.
   */
  describedBy?: string;
}) {
  const { field, fieldState } = useController({ control, name: 'reason' as Path<T> });
  return (
    <TextArea
      label="Reason"
      description={description}
      maxLength={AREA_REASON_MAX}
      name={field.name}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      textAreaRef={field.ref}
      autoFocus={autoFocus}
      {...(describedBy === undefined ? {} : { 'aria-describedby': describedBy })}
      isRequired
      {...(fieldState.error?.message === undefined
        ? {}
        : { errorMessage: fieldState.error.message })}
    />
  );
}

/** The route of a call, as `toUiError` reads it. */
export type FailedRoute = Parameters<typeof toUiError>[1];

/** Runs a form's change; `useSubmitChange` says how. */
export type SubmitChange = <T extends FieldValues>(
  form: UseFormReturn<T, unknown, T>,
  route: FailedRoute,
  onSending: (isSending: boolean) => void,
  work: () => Promise<void>,
) => Promise<void>;

/**
 * Runs a form's change: a failure of the server goes to the form and its fields. With no code
 * given (Cancel, Escape, a tap outside the dialog) nothing was sent, and the form stays as it was.
 * With no word of the server the change may have been made all the same: what the page behind the
 * form shows is read again, so that it is true whether the form is sent once more or closed.
 * `onSending` tells the form's dialog while the change is on its way: it stays till then, since a
 * failure must find its form.
 */
export function useSubmitChange(): SubmitChange {
  const queryClient = useQueryClient();
  return async (form, route, onSending, work) => {
    onSending(true);
    try {
      await work();
    } catch (error) {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, route);
      if (NO_WORD_KINDS.has(failure.kind)) void queryClient.invalidateQueries();
      applyServerErrors(form, {
        message: failure.message,
        fieldErrors: failure.fieldErrors,
        requestId: failure.requestId ?? null,
      });
    } finally {
      onSending(false);
    }
  };
}

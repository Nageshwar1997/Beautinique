import { toUiError } from '@beautinique/frontend-api-client';
import { isStepUpCancelled } from '@beautinique/frontend-auth-ui';
import { Badge, TextArea } from '@beautinique/frontend-components';
import { applyServerErrors } from '@beautinique/frontend-forms';
import {
  AREA_REASON_MAX,
  AREA_REASON_MIN,
  STAFF_ROLE_LABELS,
  type AreaGap,
  type Hub,
  type SubDistrictArea,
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

import { useAdminClient } from './admin.tsx';

// What the pages of the sub-districts share (D-534): the badges, what a sub-district lacks in
// words, the reason of a change, and how a change's failure reaches its form.

export function SwitchBadge({ on }: { on: boolean }) {
  return (
    <Badge tone={on ? 'info' : 'neutral'} dot>
      {on ? 'On' : 'Off'}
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

/** "1 pincode" or "12 pincodes". */
export const pincodeCount = (count: number) =>
  count === 1 ? '1 pincode' : `${String(count)} pincodes`;

/** "12 pincodes need a look". */
export const toLookWords = (count: number) =>
  `${pincodeCount(count)} ${count === 1 ? 'needs' : 'need'} a look`;

/** What a sub-district lacks to go on, in words, each with its gap (D-022, D-531 rule 7). */
export function gapLines(
  area: Pick<SubDistrictArea, 'gaps' | 'pincodesToLook'>,
  hub: Pick<Hub, 'short'> | null = null,
): { gap: AreaGap; text: string }[] {
  const short = (hub?.short ?? [])
    .map(({ role, has, asked }) => `${STAFF_ROLE_LABELS[role]} ${String(has)}/${String(asked)}`)
    .join(', ');
  const words: Readonly<Record<AreaGap, string>> = {
    retired: 'Not in the last location import',
    noHub: 'No hub yet',
    hubStaffShort: `Its hub's staff list is short${short === '' ? '' : `: ${short}`}`,
    noWarehouse: 'No main warehouse yet',
    warehouseStaffShort: "The warehouse's staff list is short",
    noSubDistrictOn: 'No sub-district is on',
    noDistrictOn: 'No district is on',
    pincodesToLook: toLookWords(area.pincodesToLook),
  };
  return area.gaps.map((gap) => ({ gap, text: words[gap] }));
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
}: {
  control: Control<T, unknown, T>;
  description: string;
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
      isRequired
      {...(fieldState.error?.message === undefined
        ? {}
        : { errorMessage: fieldState.error.message })}
    />
  );
}

/**
 * Runs a form's change: a failure of the server goes to the form and its fields. With no code
 * given (Cancel, Escape, a tap outside the dialog) nothing was sent, and the form stays as it was.
 */
export async function submitChange<T extends FieldValues>(
  form: UseFormReturn<T, unknown, T>,
  route: Parameters<typeof toUiError>[1],
  work: () => Promise<void>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (isStepUpCancelled(error)) return;
    const failure = toUiError(error, route);
    applyServerErrors(form, {
      message: failure.message,
      fieldErrors: failure.fieldErrors,
      requestId: failure.requestId ?? null,
    });
  }
}

/** Reads again everything the pages show of the areas: a change of one part shows in the others. */
export function useAreaRefresh(): () => Promise<void> {
  const client = useAdminClient();
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(
      [
        client.area,
        client.areaPincodes,
        client.areaUnmapped,
        client.areaDistrict,
        client.areaState,
        client.areaStates,
      ].map((route) => queryClient.invalidateQueries({ queryKey: route.routeKey })),
    );
  };
}

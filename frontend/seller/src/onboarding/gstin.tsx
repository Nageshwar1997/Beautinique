import { Badge, Button } from '@beautinique/frontend-components';
import { TextFormField } from '@beautinique/frontend-forms';
import type { GstinCheck } from '@beautinique/shared-contracts';
import { dummyGstinSchema, gstinSchema, makeDummyGstin } from '@beautinique/shared-validators';
import type { FieldValues, Path, PathValue, UseFormReturn } from 'react-hook-form';

// The GSTIN of a state: in the application (D-552 rule 9), and of one more state (D-553 rule 10).

/** What is wrong with a GSTIN of a state; undefined for one that is right. */
export function gstinProblem(
  gstin: string,
  gstCode: string,
  gstinCheck: GstinCheck,
): string | undefined {
  const read = (gstinCheck === 'dummy' ? dummyGstinSchema : gstinSchema).safeParse(gstin);
  if (!read.success) return read.error.issues[0]?.message ?? 'A GSTIN is 15 letters and digits.';
  return read.data.startsWith(gstCode)
    ? undefined
    : `A GSTIN of this state starts with ${gstCode}.`;
}

export interface GstinFieldProps<T extends FieldValues, V> {
  form: UseFormReturn<T, unknown, V>;
  name: Path<T>;
  state: { name: string; gstCode: string };
  gstinCheck: GstinCheck;
}

/** Its field; where only dummy ones are taken, with a button that makes one. */
export function GstinField<T extends FieldValues, V>({
  form,
  name,
  state,
  gstinCheck,
}: GstinFieldProps<T, V>) {
  return (
    <div className="flex flex-col gap-2">
      <TextFormField
        control={form.control}
        name={name}
        label={`GSTIN of ${state.name}`}
        description={`15 letters and digits. It starts with ${state.gstCode}.`}
        autoComplete="off"
        spellCheck="false"
      />
      {gstinCheck === 'dummy' ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label={`Make a dummy GSTIN of ${state.name}`}
            onPress={() => {
              form.setValue(name, makeDummyGstin(state.gstCode) as PathValue<T, Path<T>>, {
                shouldDirty: true,
                shouldValidate: true,
                shouldTouch: true,
              });
            }}
          >
            Make a dummy GSTIN
          </Button>
          <Badge tone="warning">DUMMY</Badge>
        </div>
      ) : null}
    </div>
  );
}

import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { Alert, Badge, Button, Skeleton } from '@beautinique/frontend-components';
import { CheckboxFormField, TextFormField } from '@beautinique/frontend-forms';
import {
  sellerGstSchema,
  type RouteOutput,
  type SellerApplication,
  type SellerGst,
  type catalogRoutes,
} from '@beautinique/shared-contracts';
import { dummyGstinSchema, gstinSchema, makeDummyGstin } from '@beautinique/shared-validators';
import { useQuery } from '@tanstack/react-query';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { array, boolean, number, object, string, type output } from 'zod';

import { useSellerClient } from '../seller.tsx';
import { Unfold } from './business.tsx';
import { SectionDetails } from './details.tsx';
import { DocumentField, documentsOf } from './documents.tsx';
import { SectionForm, type FieldIssue, type PartForm } from './section-form.tsx';
import { SectionPage } from './section-page.tsx';

// A GSTIN and its certificate for each state the seller sells from (D-552 rules 9 and 10): only
// states with an open warehouse, at least one. Its validators come with this page alone.

type Options = RouteOutput<typeof catalogRoutes.applicationOptions>;

const typed = object({
  states: array(object({ code: number(), isChosen: boolean(), gstin: string() })),
});
export type GstTyped = output<typeof typed>;

/** The states a seller chooses from: those with an open warehouse, and what was saved before. */
export function statesOf(
  { states }: Pick<Options, 'states'>,
  { gst }: Pick<SellerApplication, 'gst'>,
) {
  const saved = new Set(gst.value?.registrations.map(({ stateCode }) => stateCode));
  return states.filter(({ code, warehouse }) => warehouse || saved.has(code));
}

export function gstForm({ states, gstinCheck }: Options): PartForm<GstTyped, SellerGst> {
  const byCode = new Map(states.map((state) => [state.code, state]));
  const schema = gstinCheck === 'dummy' ? dummyGstinSchema : gstinSchema;
  const chosenOf = (its: GstTyped) => its.states.filter(({ isChosen }) => isChosen);
  return {
    typed,
    contract: sellerGstSchema,
    toValue: (its) => ({
      registrations: chosenOf(its).map(({ code, gstin }) => ({ stateCode: code, gstin })),
    }),
    fieldOf(path, its) {
      const at = /^registrations\.(\d+)/.exec(path);
      // The list has every state, the value only the chosen ones.
      const chosen = at === null ? undefined : chosenOf(its)[Number(at[1])];
      if (chosen === undefined) return 'states.0.isChosen';
      const place = `states.${String(its.states.indexOf(chosen))}`;
      return path.endsWith('.stateCode') ? `${place}.isChosen` : `${place}.gstin`;
    },
    words(field, its) {
      if (field.endsWith('.isChosen')) return 'Choose at least one state.';
      const { gstin = '' } = its.states[Number(field.split('.')[1])] ?? {};
      return gstin.trim() === '' ? 'Write the GSTIN.' : 'A GSTIN is 15 letters and digits.';
    },
    more: (its): readonly FieldIssue[] =>
      its.states.flatMap(({ code, isChosen, gstin }, at): FieldIssue[] => {
        const state = byCode.get(code);
        if (!isChosen || state === undefined) return [];
        if (!state.warehouse) {
          return [
            {
              field: `states.${String(at)}.isChosen`,
              message: 'No warehouse is open in this state now. Leave it out.',
            },
          ];
        }
        const field = `states.${String(at)}.gstin`;
        const read = schema.safeParse(gstin);
        if (!read.success) {
          return read.error.issues.slice(0, 1).map(({ message }) => ({ field, message }));
        }
        return read.data.startsWith(state.gstCode)
          ? []
          : [{ field, message: `A GSTIN of this state starts with ${state.gstCode}.` }];
      }),
  };
}

export const gstValues =
  (states: Options['states']) =>
  (value: SellerGst | null): GstTyped => {
    const saved = new Map(value?.registrations.map(({ stateCode, gstin }) => [stateCode, gstin]));
    return {
      states: states.map(({ code }) => ({
        code,
        // The only one there is needs no choice.
        isChosen: saved.has(code) || (value === null && states.length === 1),
        gstin: saved.get(code) ?? '',
      })),
    };
  };

function StateFields({
  form,
  at,
  state,
  isDummy,
  application,
}: {
  form: UseFormReturn<GstTyped, unknown, SellerGst>;
  at: number;
  state: Options['states'][number];
  isDummy: boolean;
  application: SellerApplication;
}) {
  const { control } = form;
  const place = String(at) as `${number}`;
  const isChosen = useWatch({ control, name: `states.${place}.isChosen` });
  const goes = documentsOf(application, 'gstCertificate', state.code).length > 0;
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <CheckboxFormField control={control} name={`states.${place}.isChosen`}>
          {state.name}
        </CheckboxFormField>
        {state.warehouse ? null : <Badge tone="warning">No open warehouse</Badge>}
      </div>
      <Unfold isOpen={isChosen}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <TextFormField
              control={control}
              name={`states.${place}.gstin`}
              label={`GSTIN of ${state.name}`}
              description={`15 letters and digits. It starts with ${state.gstCode}.`}
              autoComplete="off"
              spellCheck="false"
            />
            {isDummy ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Make a dummy GSTIN of ${state.name}`}
                  onPress={() => {
                    form.setValue(`states.${place}.gstin`, makeDummyGstin(state.gstCode), {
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
          <DocumentField
            application={application}
            kind="gstCertificate"
            stateCode={state.code}
            label={`GST certificate of ${state.name}`}
            description="With the address of our warehouse there as an additional place of business. Only a dummy one. It is kept as soon as it is added."
          />
        </div>
      </Unfold>
      {goes && !isChosen ? (
        <Alert tone="warning">
          When you save, the GSTIN of {state.name} goes, and its certificate is deleted.
        </Alert>
      ) : null}
    </li>
  );
}

function GstForm({ application, options }: { application: SellerApplication; options: Options }) {
  const client = useSellerClient();
  const states = statesOf(options, application);
  if (states.length === 0) {
    return (
      <Alert tone="info" title="Beautinique has no warehouse open yet.">
        You sell from the states where we keep your goods. Fill in the other parts now, and come
        back here once a warehouse is open.
      </Alert>
    );
  }
  return (
    <SectionForm<GstTyped, SellerGst>
      section="gst"
      title="The states you sell from"
      application={application}
      part={gstForm(options)}
      valuesOf={gstValues(states)}
      first="states.0.isChosen"
      save={(body) => client.applicationGst({ body })}
    >
      {(form) => (
        <>
          <p className="text-foreground-muted">
            These are the states with an open warehouse of ours. Choose one or more.
          </p>
          <ul className="flex flex-col gap-4">
            {states.map((state, at) => (
              <StateFields
                key={state.code}
                form={form}
                at={at}
                state={state}
                isDummy={options.gstinCheck === 'dummy'}
                application={application}
              />
            ))}
          </ul>
        </>
      )}
    </SectionForm>
  );
}

export function GstPage() {
  const client = useSellerClient();
  const options = useQuery(client.applicationOptions.query());
  return (
    <SectionPage
      section="gst"
      details={(application) => (
        <Card title="What you sent" index={0} headingLevel={2}>
          <SectionDetails section="gst" application={application} />
        </Card>
      )}
    >
      {(application) => (
        <>
          <ReadProblem
            page={options}
            route={client.applicationOptions.route}
            what="The list of states"
          />
          {options.isPending ? <Skeleton shape="block" className="h-60 w-full" /> : null}
          {options.data === undefined ? null : (
            <GstForm
              // Its fields are the states of the list: another list is another form.
              key={statesOf(options.data, application)
                .map(({ code }) => code)
                .join()}
              application={application}
              options={options.data}
            />
          )}
        </>
      )}
    </SectionPage>
  );
}

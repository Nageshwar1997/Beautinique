import { Card } from '@beautinique/frontend-app-shell';
import { NO_WORD_KINDS, toUiError } from '@beautinique/frontend-api-client';
import {
  ErrorSummary,
  Form,
  FormError,
  LoadNewValues,
  SubmitButton,
  applyServerErrors,
  useOpened,
  useZodForm,
} from '@beautinique/frontend-forms';
import type { SellerApplication, SellerFormSection } from '@beautinique/shared-contracts';
import type { ReactNode } from 'react';
import type { DefaultValues, FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { NEVER, type ZodType } from 'zod';

import { useSellerClient } from '../seller.tsx';
import { SECTION, useKeep } from './application.tsx';
import { useHold } from './hold.tsx';

// The form of a part (D-552 rule 3): its own Save, which a tab that is behind may not make, and the
// server's words under the field they are about.

/** The field that a wrong value was typed in, and the words for its person. */
export interface FieldIssue {
  field: string;
  message: string;
}

export interface PartForm<T extends FieldValues, V extends FieldValues> {
  /** What is typed. */
  typed: ZodType<T, T>;
  /** The contract that the server reads the value with. */
  contract: ZodType<V>;
  toValue: (typed: T) => unknown;
  /** The field of a place in the value ("epr.number"). */
  fieldOf: (path: string, typed: T) => string;
  /** What to do about a field that the contract does not take. */
  words: (field: string, typed: T) => string;
  /** The rules that the server has besides the contract. */
  more?: (typed: T) => readonly FieldIssue[];
}

const pathOf = (field: string) =>
  field.split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part));

/**
 * The check of a form is the contract itself, so nothing gets past it that the server's own check
 * would refuse; only the words are the form's, one message a field.
 */
export function partSchema<T extends FieldValues, V extends FieldValues>({
  typed,
  contract,
  toValue,
  fieldOf,
  words,
  more,
}: PartForm<T, V>): ZodType<V, T> {
  return typed.transform((values, context) => {
    const read = contract.safeParse(toValue(values));
    const said = new Set<string>();
    const say = ({ field, message }: FieldIssue) => {
      if (said.has(field)) return;
      said.add(field);
      context.addIssue({ code: 'custom', path: pathOf(field), message });
    };
    if (!read.success) {
      for (const { path } of read.error.issues) {
        const field = fieldOf(path.map(String).join('.'), values);
        say({ field, message: words(field, values) });
      }
    }
    for (const issue of more?.(values) ?? []) say(issue);
    return read.success && said.size === 0 ? read.data : NEVER;
  });
}

/** A value with the count of its changes, as its form was opened with it. */
interface Saved<V> {
  version: number;
  value: V | null;
}

export interface ValueFormProps<T extends FieldValues, V extends FieldValues> {
  title: string;
  /** What is saved now. */
  record: Saved<V>;
  part: PartForm<T, V>;
  valuesOf: (value: V | null) => T;
  /** The field that has the focus once new values are in. */
  first: Path<T>;
  route: Parameters<typeof toUiError>[1];
  /** Saves it, puts it on every page, and says so. */
  save: (body: { version: number; value: V }) => Promise<Saved<V>>;
  readAgain: () => Promise<void>;
  children: (form: UseFormReturn<T, unknown, V>) => ReactNode;
}

/** A form with its own Save, which stays open after it for the next one. */
export function ValueForm<T extends FieldValues, V extends FieldValues>({
  title,
  record,
  part,
  valuesOf,
  first,
  route,
  save,
  readAgain,
  children,
}: ValueFormProps<T, V>) {
  const form = useZodForm<T, V>(partSchema(part), {
    defaultValues: valuesOf(record.value) as DefaultValues<T>,
  });
  const opened = useOpened<Saved<V>, T, V>({
    form,
    record,
    changeOf: ({ version }) => String(version),
    valuesOf: ({ value }) => valuesOf(value) as DefaultValues<T>,
    first,
    readAgain,
  });
  useHold(form.formState.isDirty ? 'form' : null);
  return (
    <Card title={title} index={0} headingLevel={2}>
      <Form
        form={form}
        aria-label={title}
        className="flex flex-col gap-5"
        onSubmit={async (value) => {
          try {
            const after = await opened.send((seen) => save({ version: Number(seen), value }));
            opened.saved(after);
            form.reset(valuesOf(after.value));
          } catch (error) {
            const failure = toUiError(error, route);
            // The save may have been made all the same.
            if (NO_WORD_KINDS.has(failure.kind)) void readAgain();
            const typed = form.getValues();
            applyServerErrors(form, {
              message: failure.message,
              fieldErrors: Object.fromEntries(
                Object.entries(failure.fieldErrors).map(([path, message]) => [
                  part.fieldOf(path.replace(/^value\./, ''), typed),
                  message,
                ]),
              ),
              requestId: failure.requestId ?? null,
            });
          }
        }}
      >
        <FormError />
        <LoadNewValues load={opened.load} />
        <ErrorSummary />
        {children(form)}
        <SubmitButton variant="primary" className="w-full sm:w-auto sm:self-end">
          Save
        </SubmitButton>
      </Form>
    </Card>
  );
}

export interface SectionFormProps<T extends FieldValues, V extends FieldValues> extends Pick<
  ValueFormProps<T, V>,
  'title' | 'part' | 'valuesOf' | 'first' | 'children'
> {
  section: SellerFormSection;
  application: SellerApplication;
  save: (body: { version: number; value: V }) => Promise<SellerApplication>;
}

/** The form of a part of the application, whose save gives the whole of it back. */
export function SectionForm<T extends FieldValues, V extends FieldValues>({
  section,
  application,
  save,
  ...form
}: SectionFormProps<T, V>) {
  const client = useSellerClient();
  const { keep, readAgain, say } = useKeep();
  const savedOf = (one: SellerApplication) => one[section] as Saved<V>;
  return (
    <ValueForm<T, V>
      {...form}
      record={savedOf(application)}
      route={client.applicationBusiness.route}
      save={async (body) => {
        const after = await save(body);
        keep(after);
        say(
          'Saved',
          after.sections[section] === 'done'
            ? `${SECTION[section].title} is done.`
            : `${SECTION[section].title} still needs its documents.`,
        );
        return savedOf(after);
      }}
      readAgain={readAgain}
    />
  );
}

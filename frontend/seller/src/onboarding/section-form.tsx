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

export interface SectionFormProps<T extends FieldValues, V extends FieldValues> {
  section: SellerFormSection;
  application: SellerApplication;
  part: PartForm<T, V>;
  valuesOf: (value: V | null) => T;
  /** The field that has the focus once new values are in. */
  first: Path<T>;
  save: (body: { version: number; value: V }) => Promise<SellerApplication>;
  title: string;
  children: (form: UseFormReturn<T, unknown, V>) => ReactNode;
}

export function SectionForm<T extends FieldValues, V extends FieldValues>({
  section,
  application,
  part,
  valuesOf,
  first,
  save,
  title,
  children,
}: SectionFormProps<T, V>) {
  const client = useSellerClient();
  const { keep, readAgain, say } = useKeep();
  const savedOf = (one: SellerApplication) => one[section] as { version: number; value: V | null };
  const form = useZodForm<T, V>(partSchema(part), {
    defaultValues: valuesOf(savedOf(application).value) as DefaultValues<T>,
  });
  const opened = useOpened<{ version: number; value: V | null }, T, V>({
    form,
    record: savedOf(application),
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
            keep(after);
            opened.saved(savedOf(after));
            form.reset(valuesOf(savedOf(after).value));
            say(
              'Saved',
              after.sections[section] === 'done'
                ? `${SECTION[section].title} is done.`
                : `${SECTION[section].title} still needs its documents.`,
            );
          } catch (error) {
            const failure = toUiError(error, client.applicationBusiness.route);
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

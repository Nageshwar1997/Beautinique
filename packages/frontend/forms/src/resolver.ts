import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form';
import type { ZodType } from 'zod';

/** A zod issue, as far as the form needs it. */
interface Issue {
  code: string;
  message: string;
  path: readonly PropertyKey[];
}

/**
 * Turns zod's issues into react-hook-form's errors: one message per field, the first zod gives,
 * nested along the field's path (`address.city`, `items.0.qty`). An issue with no path belongs
 * to the whole form (`root`).
 */
export function issuesToErrors<T extends FieldValues>(issues: readonly Issue[]): FieldErrors<T> {
  const errors: Record<string, unknown> = {};
  for (const issue of issues) {
    const path = issue.path.length === 0 ? ['root'] : issue.path.map(String);
    let node = errors;
    for (const key of path.slice(0, -1)) {
      const next = node[key];
      if (typeof next === 'object' && next !== null) {
        node = next as Record<string, unknown>;
      } else {
        const created: Record<string, unknown> = {};
        node[key] = created;
        node = created;
      }
    }
    const leaf = path.at(-1) ?? 'root';
    if (node[leaf] === undefined) node[leaf] = { type: issue.code, message: issue.message };
  }
  return errors as FieldErrors<T>;
}

/**
 * The form's checks are its zod schema (RULES CR-34, DS-6.11): the same schema the contract or the
 * screen keeps, so the browser and the server say the same thing. The form keeps what the person
 * typed (`input`) and submits what the schema makes of it (`output`, trimmed and parsed).
 */
export function zodResolver<TInput extends FieldValues, TOutput extends FieldValues>(
  schema: ZodType<TOutput, TInput>,
): Resolver<TInput, unknown, TOutput> {
  return async (values) => {
    const result = await schema.safeParseAsync(values);
    if (result.success) return { values: result.data, errors: {} };
    return { values: {}, errors: issuesToErrors<TInput>(result.error.issues) };
  };
}

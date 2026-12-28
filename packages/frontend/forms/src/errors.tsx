import { Alert, Link, useReducedMotionWish } from '@beautinique/frontend-components';
import { useEffect, useRef } from 'react';
import {
  useFormContext,
  useFormState,
  type FieldError,
  type FieldErrors,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from 'react-hook-form';

/**
 * An error the server sent back for a form, in the shape of the API client's `UiError`: a message
 * for the person, the request's id for support, and the fields it found wrong.
 */
export interface ServerFormError {
  message: string;
  requestId?: string | null;
  fieldErrors?: Readonly<Record<string, string>>;
}

// react-hook-form keeps errors of the whole form under `root`, and clears them on the next submit.
const SERVER = 'root.server';
const REQUEST_ID = 'root.requestId';

/**
 * Puts a server error on the form (DS-6.11): each field error under its field, with the focus on
 * the first; the message, with the request's id, above the form in `FormError`.
 */
export function applyServerErrors<TValues extends FieldValues>(
  form: Pick<UseFormReturn<TValues, unknown, unknown>, 'setError'>,
  error: ServerFormError,
): void {
  const fields = Object.entries(error.fieldErrors ?? {});
  fields.forEach(([name, message], index) => {
    form.setError(name as Path<TValues>, { type: 'server', message }, { shouldFocus: index === 0 });
  });
  form.setError(SERVER, { type: 'server', message: error.message });
  if (error.requestId) {
    form.setError(REQUEST_ID, { type: 'server', message: error.requestId });
  }
}

/**
 * What is wrong with the whole form, read out at once: the server's message, with the request's id so
 * support can find it ("Ref"), or a rule of the schema that belongs to no field. Nothing when there
 * is none. The button is at the end of a long form and this at its top, so the page, or the dialog,
 * scrolls just enough to show it, unless the focus went to a wrong field (DS-6.11).
 */
export function FormError({ className }: { className?: string }) {
  const { errors, submitCount } = useFormState();
  const isStill = useReducedMotionWish();
  const box = useRef<HTMLDivElement>(null);
  const server = errors.root?.server;
  const message = server?.message ?? errors.root?.message;
  const now = useRef({ isMissed: false, isStill });
  now.current = { isMissed: message !== undefined && !isAtField(errors), isStill };
  // For each new answer of the server, and each submit that a rule stops; not while someone types.
  useEffect(() => {
    if (!now.current.isMissed) return;
    box.current?.scrollIntoView({
      block: 'nearest',
      behavior: now.current.isStill ? 'auto' : 'smooth',
    });
  }, [server, submitCount]);
  if (message === undefined) return null;
  const requestId = errors.root?.requestId?.message;
  return (
    <div ref={box} className="scroll-my-4">
      <Alert tone="error" live title={message} {...(className === undefined ? {} : { className })}>
        {requestId === undefined ? null : (
          <span className="text-xs">
            Ref: <span className="font-mono select-all">{requestId}</span>
          </span>
        )}
      </Alert>
    </div>
  );
}

interface Problem {
  name: string;
  message: string;
  error: FieldError;
}

/** Every field error, in the form's order, with its path (`address.city`). */
function problems(errors: FieldErrors, prefix = ''): Problem[] {
  const found: Problem[] = [];
  for (const [key, value] of Object.entries(errors)) {
    if (key === 'root' || value === undefined) continue;
    const name = prefix ? `${prefix}.${key}` : key;
    const error = value as FieldError & FieldErrors;
    if (typeof error.message === 'string') found.push({ name, message: error.message, error });
    else found.push(...problems(error, name));
  }
  return found;
}

/**
 * Whether the focus went to a wrong field, so its own message is what the person sees. A field that
 * the server names and the form does not have takes no focus.
 */
function isAtField(errors: FieldErrors): boolean {
  const first = problems(errors)[0]?.error;
  return first !== undefined && (first.type !== 'server' || first.ref?.focus !== undefined);
}

const plural = (count: number) => (count === 1 ? '1 problem' : `${String(count)} problems`);

/**
 * For a long form: after a submit with errors, a list of them at the top, each a link that moves
 * the focus to its field (DS-6.11).
 */
export function ErrorSummary({ className }: { className?: string }) {
  const { setFocus } = useFormContext();
  const { errors, submitCount } = useFormState();
  const list = problems(errors);
  if (submitCount === 0 || list.length === 0) return null;
  return (
    <Alert
      tone="error"
      title={`Fix ${plural(list.length)} to continue`}
      {...(className === undefined ? {} : { className })}
    >
      <ul className="mt-1 list-disc ps-5">
        {list.map((problem) => (
          <li key={problem.name}>
            <Link
              onPress={() => {
                setFocus(problem.name);
              }}
            >
              {problem.message}
            </Link>
          </li>
        ))}
      </ul>
    </Alert>
  );
}

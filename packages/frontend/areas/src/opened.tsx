import { ApiError, toUiError } from '@beautinique/frontend-api-client';
import { Button } from '@beautinique/frontend-components';
import { useEffect, useRef, useState } from 'react';
import type { DefaultValues, FieldValues, Path, UseFormReturn } from 'react-hook-form';

// A form that writes a whole record over says which change of the record it was opened with (its
// body's `seen`), and the service refuses one that is behind (a 409 `CONFLICT`), so what someone
// else saved is never lost. What was typed stays until its person loads the new values.

export interface OpenedOptions<R, T extends FieldValues> {
  form: UseFormReturn<T, unknown, T>;
  /** The record as the page has it now: a new one once the page is read again. */
  record: R;
  /** The time of its last change; `null` for one that is not there yet. */
  changeOf: (record: R) => string | null;
  valuesOf: (record: R) => DefaultValues<T>;
  /** The field that has the focus once new values are in. */
  first: Path<T>;
  /** Reads the page of the record again. */
  readAgain: () => Promise<void>;
}

/** Sends the record, with `seen` in its body: the change the form was opened with. */
type Save<A> = (seen: string | null | undefined) => Promise<A>;

export interface Opened {
  /** Sends the save: a refused one reads the page again, before its error shows. */
  send: <A>(save: Save<A>) => Promise<A>;
  /** Puts the new values in the form; undefined while there are none. */
  load: (() => void) | undefined;
}

/**
 * For the server of the release before `seen`, while its deploy is behind the app's or it was put
 * back: it refuses a body with a field it does not know before it does anything, so the save goes
 * once more as that server takes it, with no check. To be removed in the next release.
 */
async function saveWith<A>(save: Save<A>, seen: string | null): Promise<A> {
  try {
    return await save(seen);
  } catch (error) {
    const { kind, fieldErrors } = toUiError(error);
    if (kind !== 'validation' || !('body' in fieldErrors)) throw error;
    return save(undefined);
  }
}

/** What a form was opened with, and the way on when someone else changed it since. */
export function useOpened<R, T extends FieldValues>({
  form,
  record,
  changeOf,
  valuesOf,
  first,
  readAgain,
}: OpenedOptions<R, T>): Opened {
  // Not the page's record of now: a save after a read behind the form must still be refused.
  const [opened, setOpened] = useState(record);
  const [isRefused, setRefused] = useState(false);
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    // Its button is gone with the press, and the focus with it.
    if (loads > 0) form.setFocus(first);
  }, [loads, form, first]);
  return {
    async send(save) {
      try {
        return await saveWith(save, changeOf(opened));
      } catch (error) {
        if (error instanceof ApiError && error.code === 'CONFLICT') {
          await readAgain();
          setRefused(true);
        }
        throw error;
      }
    },
    load:
      isRefused && changeOf(record) !== changeOf(opened)
        ? () => {
            form.reset(valuesOf(record));
            setOpened(record);
            setRefused(false);
            setLoads(loads + 1);
          }
        : undefined,
  };
}

/** Under the form's error, when someone else changed the record: the way to what it is now. */
export function LoadNewValues({ load }: Pick<Opened, 'load'>) {
  const box = useRef<HTMLDivElement>(null);
  const isShown = load !== undefined;
  useEffect(() => {
    // "Save" is at the end of a long form, and this is at its top, under the error.
    if (isShown) box.current?.scrollIntoView({ block: 'center' });
  }, [isShown]);
  if (load === undefined) return null;
  return (
    <div
      ref={box}
      className="flex flex-col items-start gap-2 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <p className="text-foreground-muted">
        What you wrote is still here. The new values take its place, then you can change them.
      </p>
      <Button variant="outline" size="sm" className="shrink-0" onPress={load}>
        Load the new values
      </Button>
    </div>
  );
}

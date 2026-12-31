import { Link } from '@beautinique/frontend-components';
import { CheckboxFormField } from '@beautinique/frontend-forms';
import { useFormContext } from 'react-hook-form';

import { AUTH_PATHS } from './config.tsx';
import type { Failure } from './failure.ts';

// The two consents of a new account in a partner app (D-551 rule 4, D-554 rule 6): the person's own
// ticks, both empty at first, in the sign-up and where an invite of a store is accepted.

/** The two ticks, as the forms that have them name them. */
export interface Consents {
  adult: boolean;
  notice: boolean;
}

/** The two ticks of the `Form` around them. The Data notice opens beside it, which keeps what was typed. */
export function ConsentTicks() {
  const { control } = useFormContext<Consents>();
  return (
    <div className="flex flex-col gap-1">
      <CheckboxFormField control={control} name="adult">
        I am 18 or older
      </CheckboxFormField>
      <CheckboxFormField control={control} name="notice">
        <span>
          I have read the{' '}
          <Link href={AUTH_PATHS.dataNotice} target="_blank">
            Data notice
          </Link>{' '}
          and agree to it
        </span>
      </CheckboxFormField>
    </div>
  );
}

/** The server names the notice's version; the form's field for it is the tick. */
export function asNoticeField(failure: Failure): Failure {
  const { noticeVersion, ...rest } = failure.fieldErrors ?? {};
  return noticeVersion === undefined
    ? failure
    : { ...failure, fieldErrors: { ...rest, notice: noticeVersion } };
}

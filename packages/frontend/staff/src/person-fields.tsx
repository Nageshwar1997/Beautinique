import { FieldRow, type SingleSelectProps } from '@beautinique/frontend-components';
import { DateFormField, SelectFormField, TextFormField } from '@beautinique/frontend-forms';
import { EMAIL_MAX, PERSON_NAME } from '@beautinique/shared-contracts';
import { useFormContext } from 'react-hook-form';
import { email, string } from 'zod';

import { lastDayField, lastDayMax } from './parts.ts';

// Whom an invite is for (D-545, D-554): the same fields in the staff's apps and in a seller's own.

/** The checks of a new person: their name and email, and the last day of their role. */
export const personChecks = (today: string) => ({
  name: string()
    .trim()
    .min(PERSON_NAME.min, 'Write their name.')
    .max(PERSON_NAME.max, `The name is ${String(PERSON_NAME.max)} characters or less.`)
    .regex(PERSON_NAME.letters, 'Type the name again: a hidden character came with it.'),
  email: email('Write an email like name@example.com.').max(
    EMAIL_MAX,
    `An email is ${String(EMAIL_MAX)} characters or less.`,
  ),
  lastDay: lastDayField(today),
});

/** A role's last day, in a form that has `lastDay`. */
export function LastDayField({ today, description }: { today: string; description?: string }) {
  const { control } = useFormContext<{ lastDay: string }>();
  return (
    <DateFormField
      control={control}
      name="lastDay"
      label="Last day"
      {...(description === undefined ? {} : { description })}
      minValue={today}
      maxValue={lastDayMax(today)}
      isRequired
    />
  );
}

/** The roles to choose from, in a form that has `role`. */
export function RoleField({ roles }: { roles: SingleSelectProps['options'] }) {
  const { control } = useFormContext<{ role: string }>();
  return <SelectFormField control={control} name="role" label="Role" options={roles} isRequired />;
}

export interface PersonFieldsProps {
  today: string;
  roles: SingleSelectProps['options'];
  /** What an email must be to be invited here. */
  emailAbout: string;
}

/** A new person's name, email, role and last day, in a form whose schema has `personChecks`. */
export function PersonFields({ today, roles, emailAbout }: PersonFieldsProps) {
  const { control } = useFormContext<{ name: string; email: string }>();
  return (
    <FieldRow className="md:grid-cols-2">
      <TextFormField
        control={control}
        name="name"
        label="Name"
        autoComplete="off"
        maxLength={PERSON_NAME.max}
        description="As the staff list shows it."
        isRequired
      />
      <TextFormField
        control={control}
        name="email"
        label="Email"
        type="email"
        autoComplete="off"
        maxLength={EMAIL_MAX}
        description={emailAbout}
        isRequired
      />
      <RoleField roles={roles} />
      <LastDayField today={today} />
    </FieldRow>
  );
}

# @beautinique/frontend-forms

The form fields of every Beautinique app: react-hook-form with the contract's zod schema, visible labels, field and summary errors.

## Install

```sh
npm install @beautinique/frontend-forms
```

Import the package's Tailwind CSS in every app and playground that shows its components, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-forms/tailwind.css';
```

## Usage

The schema is the contract's, or the screen's own. A field is checked when it is left, then as it is typed in (when a press on something else leaves it, after that press has had its click, so an error line never moves a button from under the finger); a submit with something wrong moves the focus to the first wrong field.

```tsx
import {
  Form,
  FormError,
  PasswordFormField,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';

const form = useZodForm(signInSchema, { defaultValues: { email: '', password: '' } });

<Form
  form={form}
  aria-label="Sign in"
  onSubmit={async (values) => {
    try {
      await client.signIn({ body: values });
    } catch (error) {
      const { message, fieldErrors, requestId } = toUiError(error, client.signIn.route);
      applyServerErrors(form, { message, fieldErrors, requestId: requestId ?? null });
    }
  }}
>
  <FormError />
  <TextFormField control={form.control} name="email" label="Email" type="email" />
  <PasswordFormField control={form.control} name="password" label="Password" />
  <SubmitButton>Continue</SubmitButton>
</Form>;
```

Put a `FormError` in every form: it is the only place that says what belongs to no field.

## API

- `useZodForm(schema, options)`: react-hook-form's `useForm`, checked by the zod schema; `onSubmit` gets what the schema makes of the values.
- `Form` (`form`, `onSubmit`, `aria-label?`, `className?`): the `<form>`, one submit at a time. A submit that throws is not caught here.
- `SubmitButton`: the `Button` that is pending while the submit runs.
- The fields, each a control of `@beautinique/frontend-components` with `control` and `name` in place of its value (a `name` the form does not have does not compile): `TextFormField`, `TextAreaFormField` (its `maxLength` is counted), `PasswordFormField`, `CodeFormField` (`submitOnComplete`), `CheckboxFormField`, `RadioGroupFormField`, `SelectFormField`, `MultiSelectFormField`, `ComboBoxFormField`, `HierarchyFormField`, `MultiHierarchyFormField`, `ColorFormField`, `DateFormField`, `DateRangeFormField`.
- `applyServerErrors(form, error)`: puts a server's error (`ServerFormError`: `message`, `requestId?`, `fieldErrors?`) on the form: each field's under its field, the message in `FormError`.
- `FormError`: the server's message with its "Ref", or a rule of the schema that belongs to no field; read out at once, and brought into view when the focus did not go to a wrong field.
- `ErrorSummary`: for a long form, the list of what is wrong after a submit, each a link to its field.
- `useOpened`, `LoadNewValues`: for a form that writes a whole record over. Its save sends the change that the form was opened with (`seen`); when the server refuses it because someone else changed the record (409 `CONFLICT`), what was typed stays and "Load the new values" puts the new record in the form. A form that stays after its save calls `saved` with the answer, so its next save is of that.
- `zodResolver(schema)` and `issuesToErrors(issues)`: the parts under `useZodForm`.

Each comes with the type of its props.

## Development

- `npm test -w @beautinique/frontend-forms`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-forms`: the playground in Chromium (port 4315), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-forms`: the playground (port 5177).

## Visibility

Really: **public**. It is form fields and the way errors show; it holds no secret, and its checks are only for the person: the server checks again. Every package is published publicly (D-445); this is only to understand it.

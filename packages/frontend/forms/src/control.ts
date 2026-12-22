import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';

// The choice controls and pickers of a form: a control of `frontend-components` joined to
// react-hook-form. A choice is a finished answer, so making one also marks the field touched (the
// form checks it then, `mode: 'onTouched'`). Leaving the field marks it too (DS-6.11): a field
// passed over with no choice shows its error then, not only on submit. react-aria does not count
// the focus moving into the field's own list or calendar as leaving it.

export interface Controlled<TValues extends FieldValues, TOutput> {
  control: Control<TValues, unknown, TOutput>;
  name: FieldPath<TValues>;
}

/** The props of a control that the form gives. */
export type FormProps =
  | 'value'
  | 'defaultValue'
  | 'defaultSelected'
  | 'isSelected'
  | 'onChange'
  | 'onBlur'
  | 'name'
  | 'errorMessage'
  | 'ref';

/** The first control a person can reach in a field (not a hidden input or a hidden `<select>`). */
function firstFocusable(root: HTMLElement): HTMLElement | undefined {
  const reachable = (element: HTMLElement) =>
    element.tabIndex >= 0 &&
    !element.hasAttribute('disabled') &&
    element.closest('[aria-hidden="true"]') === null;
  const inputs = root.querySelectorAll<HTMLElement>('input:not([type="hidden"])');
  const others = root.querySelectorAll<HTMLElement>('button, [role="spinbutton"]');
  return [...inputs].find(reachable) ?? [...others].find(reachable);
}

export function useFormControl<TValues extends FieldValues, TOutput>({
  control,
  name,
}: Controlled<TValues, TOutput>) {
  const { field, fieldState } = useController({ control, name });
  const error: { errorMessage?: string } =
    fieldState.error?.message === undefined ? {} : { errorMessage: fieldState.error.message };
  return {
    value: field.value as unknown,
    name: field.name,
    change: (next: unknown) => {
      field.onChange(next);
      field.onBlur();
    },
    /** For a control that is typed in parts: the form checks it when it is left. */
    changePart: field.onChange as (next: unknown) => void,
    blur: field.onBlur,
    // The form moves the focus to the first wrong field: here, the field's first control.
    ref: (element: HTMLElement | null) => {
      field.ref(element === null ? null : { focus: () => firstFocusable(element)?.focus() });
    },
    isDisabled: field.disabled ?? false,
    error,
  };
}

// An empty text is no choice yet (a form's default), as null is.
export const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

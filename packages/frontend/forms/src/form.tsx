import { Button, cn, type ButtonProps } from '@beautinique/frontend-components';
import { useRef, type ReactNode } from 'react';
import {
  FormProvider,
  useForm,
  useFormState,
  type FieldValues,
  type UseFormProps,
  type UseFormReturn,
} from 'react-hook-form';
import type { input, output, ZodType } from 'zod';

import { usePressEnd } from './press.ts';
import { zodResolver } from './resolver.ts';

export type ZodForm<S extends ZodType<FieldValues, FieldValues>> = UseFormReturn<
  input<S>,
  unknown,
  output<S>
>;

/**
 * A react-hook-form form checked by a zod schema (DS-6.11): a field is checked when it is left,
 * then again as it is typed in until it is right; on submit the first wrong field gets the focus.
 * A field that a press on something else leaves is checked when that press has had its click.
 */
export function useZodForm<TInput extends FieldValues, TOutput extends FieldValues>(
  schema: ZodType<TOutput, TInput>,
  options: Omit<UseFormProps<TInput, unknown, TOutput>, 'resolver'> = {},
): UseFormReturn<TInput, unknown, TOutput> {
  const pressEnd = usePressEnd();
  const check = zodResolver(schema);
  return useForm<TInput, unknown, TOutput>({
    mode: 'onTouched',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    ...options,
    resolver: async (values, context, about) => {
      await pressEnd();
      return check(values, context, about);
    },
  });
}

export interface FormProps<TValues extends FieldValues, TOutput> {
  form: UseFormReturn<TValues, unknown, TOutput>;
  /** Called with the checked values. While its promise runs, the submit button shows it. */
  onSubmit: (values: TOutput) => Promise<void> | void;
  /** An accessible name, when the page has more than one form. */
  'aria-label'?: string;
  className?: string;
  children: ReactNode;
}

/**
 * The `<form>` element with its react-hook-form state for the parts inside (`SubmitButton`,
 * `FormError`, `ErrorSummary`). The browser's own checks are off: zod's messages show instead.
 * One submit at a time: while one runs, Enter in a field, a completed code or a second press does
 * nothing (a pending button is no longer a submit button, and the browser would still submit).
 * A submit that throws is not caught here: it reaches the page's error report.
 */
export function Form<TValues extends FieldValues, TOutput>({
  form,
  onSubmit,
  className,
  children,
  ...props
}: FormProps<TValues, TOutput>) {
  const running = useRef(false);
  return (
    <FormProvider {...form}>
      <form
        {...props}
        noValidate
        className={cn('flex flex-col gap-5', className)}
        onSubmit={(event) => {
          if (running.current) {
            event.preventDefault();
            return;
          }
          running.current = true;
          void form
            .handleSubmit(onSubmit)(event)
            .finally(() => {
              running.current = false;
            });
        }}
      >
        {children}
      </form>
    </FormProvider>
  );
}

export type SubmitButtonProps = Omit<ButtonProps, 'type' | 'isPending'>;

/** The form's submit button: pending while the submit runs, so it is never sent twice. */
export function SubmitButton(props: SubmitButtonProps) {
  const { isSubmitting } = useFormState();
  return <Button {...props} type="submit" isPending={isSubmitting} />;
}

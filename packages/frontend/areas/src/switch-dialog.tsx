import { Alert, Button, Dialog } from '@beautinique/frontend-components';
import { Form, FormError, SubmitButton, useZodForm } from '@beautinique/frontend-forms';
import { useState, type ReactNode } from 'react';
import { strictObject } from 'zod';

import {
  ReasonField,
  reasonField,
  submitChange,
  type FailedRoute,
  type GapLine,
} from './parts.tsx';

// Turning a place on or off (D-015, D-185): why, then a fresh code. It goes on only once nothing
// is missing, and the service checks it again; a place that is on and falls short stays on, with a
// warning (D-022).

/** The body of every switch route. */
export interface SwitchChange {
  on: boolean;
  reason: string;
}

export interface SwitchDialogProps {
  /** The place: "Haveli". */
  name: string;
  /** Its switch now; the dialog turns it the other way. */
  isOn: boolean;
  /** What it lacks: with anything missing it does not go on. */
  lacks: readonly GapLine[];
  /** What the switch does, for each way. */
  description: Readonly<Record<'on' | 'off', string>>;
  /** What this change does now, before it is saved. */
  effect?: ReactNode;
  route: FailedRoute;
  /** Sends the change, with its code, and tells the person: the dialog closes after it. */
  onChange: (change: SwitchChange, label: string) => Promise<void>;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

function SwitchForm({
  name,
  isOn,
  effect,
  route,
  onChange,
  onDone,
  onSending,
}: Pick<SwitchDialogProps, 'name' | 'isOn' | 'effect' | 'route' | 'onChange'> & {
  onDone: () => void;
  onSending: (isSending: boolean) => void;
}) {
  const form = useZodForm(strictObject({ reason: reasonField }), { defaultValues: { reason: '' } });
  const on = !isOn;
  const verb = on ? 'Turn on' : 'Turn off';
  return (
    <Form
      form={form}
      aria-label={`${verb} ${name}`}
      onSubmit={({ reason }) =>
        submitChange(form, route, onSending, async () => {
          await onChange({ on, reason }, `${verb} ${name}`);
          onDone();
        })
      }
    >
      <FormError />
      {effect}
      <ReasonField
        control={form.control}
        description="Why you turn it on or off. It is kept with your name in the audit trail."
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant={on ? 'primary' : 'destructive'}>{verb}</SubmitButton>
      </div>
    </Form>
  );
}

/** Asks why a place is turned on or off; or, not ready to go on, says what it lacks. */
export function SwitchDialog({
  name,
  isOn,
  lacks,
  description,
  effect,
  route,
  onChange,
  isOpen,
  onOpenChange,
}: SwitchDialogProps) {
  const [isSending, setSending] = useState(false);
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Dialog
      title={`${isOn ? 'Turn off' : 'Turn on'} ${name}`}
      description={isOn ? description.off : description.on}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!isSending) onOpenChange(open);
      }}
    >
      {!isOn && lacks.length > 0 ? (
        <div className="flex flex-col gap-4">
          <Alert tone="warning" title="Not ready to turn on">
            <ul className="list-disc ps-5">
              {lacks.map(({ gap, text }) => (
                <li key={gap}>{text}</li>
              ))}
            </ul>
          </Alert>
          <Button variant="outline" className="self-end" onPress={close}>
            Got it
          </Button>
        </div>
      ) : (
        <SwitchForm
          name={name}
          isOn={isOn}
          effect={effect}
          route={route}
          onChange={onChange}
          onDone={close}
          onSending={setSending}
        />
      )}
    </Dialog>
  );
}

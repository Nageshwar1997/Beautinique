import { Alert, Button, Dialog } from '@beautinique/frontend-components';
import { Form, FormError, SubmitButton, useZodForm } from '@beautinique/frontend-forms';
import { formatDate, formatTime } from '@beautinique/shared-clock';
import {
  AREA_CLOSING_MINUTES,
  type AreaSwitch,
  type OpenWork,
} from '@beautinique/shared-contracts';
import { useId, useState } from 'react';
import { strictObject } from 'zod';

import {
  ReasonField,
  openWords,
  reasonField,
  useSubmitChange,
  type FailedRoute,
  type GapLine,
} from './parts.tsx';

// Turning a place on or off (D-015, D-185): why, then a fresh code. It goes on only once nothing
// is missing, and the service checks it again; a place that is on and falls short stays on, with a
// warning (D-022). Turned off, it is closing first (D-541 rule 5): no new order, "Keep it open" for
// a mistake, and off for good once its time is up and nothing is open there.

/** The body of every switch route. */
export interface SwitchChange {
  on: boolean;
  reason: string;
}

/** What a switch can do now: go on, go off (it closes first), or stay open while it is closing. */
export type SwitchAct = 'on' | 'off' | 'keep';

export function switchAct(its: AreaSwitch): SwitchAct {
  if (its.on) return 'off';
  return its.closing === null ? 'on' : 'keep';
}

/** The button of what a switch can do now. */
export const SWITCH_WORDS: Readonly<Record<SwitchAct, string>> = Object.freeze({
  on: 'Turn on',
  off: 'Turn off',
  keep: 'Keep it open',
});

/** The same with the place's name: a dialog's title, and what the code is asked for. */
export const switchTitle = (act: SwitchAct, name: string) =>
  act === 'keep' ? `Keep ${name} open` : `${SWITCH_WORDS[act]} ${name}`;

/** What is said once it is done: "District is closing", and what that means now. */
export function switchedWords(
  what: 'State' | 'District' | 'Sub-district',
  before: AreaSwitch,
  after: { name: string; live: boolean; switch: AreaSwitch },
): { title: string; description: string } {
  const { closing, on } = after.switch;
  if (closing !== null) {
    return {
      title: `${what} is closing`,
      description: `No new order comes from ${after.name} now. It goes off at ${formatTime(new Date(closing.offFrom))} at the earliest.`,
    };
  }
  return {
    title: !on
      ? `${what} turned off`
      : before.closing === null
        ? `${what} turned on`
        : `${what} kept open`,
    description: `${after.name} is ${after.live ? 'live' : 'not live'} now.`,
  };
}

export interface ClosingNoteProps {
  closing: AreaSwitch['closing'];
  open: OpenWork;
  /** Whether the person may turn its switch: "Keep it open" is said only where it can be done. */
  canKeep: boolean;
}

/** A place that is closing, on its page: since when, what is open there, and when it goes off. */
export function ClosingNote({ closing, open, canKeep }: ClosingNoteProps) {
  if (closing === null) return null;
  const since = new Date(closing.since);
  const offFrom = new Date(closing.offFrom);
  const isClear = open.orders + open.returns === 0;
  return (
    <Alert tone="warning" title="Closing: no new order comes in">
      <p>
        Turned off on {formatDate(since)}, {formatTime(since)}. {openWords(open)}
      </p>
      <p>
        It goes off on {formatDate(offFrom)}, {formatTime(offFrom)}
        {isClear ? '.' : ' at the earliest, once that is done.'}
        {canKeep ? ' Turned off by mistake? Keep it open.' : ''}
      </p>
    </Alert>
  );
}

export interface SwitchDialogProps {
  /** The place: "Haveli". */
  name: string;
  /** Its switch now: the dialog turns it the other way, or keeps it open while it is closing. */
  its: AreaSwitch;
  /** What is open there: what its closing waits for. */
  open: OpenWork;
  /** What it lacks: with anything missing it does not go on. */
  lacks: readonly GapLine[];
  /** Said below what it lacks: who puts it right. */
  lacksHelp?: string;
  /** What the switch does, for each way. */
  description: Readonly<Record<'on' | 'off', string>>;
  /** What turning it off does now, before it is saved: a line each. */
  effect?: readonly string[];
  route: FailedRoute;
  /** Sends the change, with its code, and tells the person: the dialog closes after it. */
  onChange: (change: SwitchChange, label: string) => Promise<void>;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

/** What turning a place off does now: its own effect, what is open there, and that it closes first. */
function TurnOffEffect({
  id,
  lines,
  open,
}: {
  id: string;
  lines: readonly string[];
  open: OpenWork;
}) {
  const isClear = open.orders + open.returns === 0;
  return (
    <Alert id={id} tone="warning" title="What it does now">
      <ul className="list-disc ps-5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
        <li>
          {openWords(open)}
          {isClear ? '' : ' What is open goes on as usual.'}
        </li>
        <li>
          It closes for {AREA_CLOSING_MINUTES} minutes first: till then &quot;Keep it open&quot;
          puts a mistake right.{isClear ? '' : ' It goes off once that is done.'}
        </li>
      </ul>
    </Alert>
  );
}

function SwitchForm({
  name,
  act,
  open,
  effect = [],
  route,
  onChange,
  onDone,
  onSending,
}: Pick<SwitchDialogProps, 'name' | 'open' | 'effect' | 'route' | 'onChange'> & {
  act: SwitchAct;
  onDone: () => void;
  onSending: (isSending: boolean) => void;
}) {
  const submitChange = useSubmitChange();
  const form = useZodForm(strictObject({ reason: reasonField }), { defaultValues: { reason: '' } });
  const title = switchTitle(act, name);
  const effectId = useId();
  return (
    <Form
      form={form}
      aria-label={title}
      onSubmit={({ reason }) =>
        submitChange(form, route, onSending, async () => {
          await onChange({ on: act !== 'off', reason }, title);
          onDone();
        })
      }
    >
      <FormError />
      {act === 'off' ? <TurnOffEffect id={effectId} lines={effect} open={open} /> : null}
      <ReasonField
        control={form.control}
        description={
          act === 'keep'
            ? 'Why you keep it open. It is kept with your name in the audit trail.'
            : 'Why you turn it on or off. It is kept with your name in the audit trail.'
        }
        autoFocus
        {...(act === 'off' ? { describedBy: effectId } : {})}
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant={act === 'off' ? 'destructive' : 'primary'}>
          {SWITCH_WORDS[act]}
        </SubmitButton>
      </div>
    </Form>
  );
}

/** Asks why a place is turned on or off, or kept open; or, not ready to go on, says what it lacks. */
export function SwitchDialog({
  name,
  its,
  open,
  lacks,
  lacksHelp,
  description,
  effect,
  route,
  onChange,
  isOpen,
  onOpenChange,
}: SwitchDialogProps) {
  const [isSending, setSending] = useState(false);
  // What it was opened for stays till it has left: the switch itself has turned by then.
  const now = switchAct(its);
  const [shown, setShown] = useState({ isOpen, act: now });
  if (isOpen !== shown.isOpen) setShown({ isOpen, act: isOpen ? now : shown.act });
  const { act } = shown;
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Dialog
      title={switchTitle(act, name)}
      description={
        act === 'keep'
          ? 'New orders come in again, as they did before it was turned off.'
          : description[act]
      }
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (!isSending) onOpenChange(next);
      }}
    >
      {act === 'on' && lacks.length > 0 ? (
        <div className="flex flex-col gap-4">
          <Alert tone="warning" title="Not ready to turn on">
            <ul className="list-disc ps-5">
              {lacks.map(({ gap, text }) => (
                <li key={gap}>{text}</li>
              ))}
            </ul>
            {lacksHelp === undefined ? null : <p className="mt-2">{lacksHelp}</p>}
          </Alert>
          <Button variant="outline" className="self-end" onPress={close}>
            Got it
          </Button>
        </div>
      ) : (
        <SwitchForm
          key={act}
          name={name}
          act={act}
          open={open}
          {...(effect === undefined ? {} : { effect })}
          route={route}
          onChange={onChange}
          onDone={close}
          onSending={setSending}
        />
      )}
    </Dialog>
  );
}

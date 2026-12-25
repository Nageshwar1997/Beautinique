import { useRetryCountdown } from '@beautinique/frontend-app-shell';
import {
  Alert,
  Badge,
  Button,
  FieldRow,
  Radio,
  RadioGroup,
  TextField,
  cn,
  useMotionPreset,
  useReducedMotionWish,
} from '@beautinique/frontend-components';
import {
  DeliveryIcon,
  MapPointIcon,
  RefreshIcon,
  SuccessIcon,
  WalletIcon,
} from '@beautinique/frontend-icons';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { feeLine, paymentLine, promiseLine, type DeliveryLine } from './delivery-words.ts';
import { placeWords, stateOf, usePlace, type KnownPincode, type StateAnswer } from './place.tsx';

// The check of a pincode (16-app-customer ST-2, D-538 rule 6, D-542 rule 3): the field, and under it
// the answer. Home has it as its card and the header opens it in a panel; both show the one place.

const PINCODE = /^[1-9]\d{5}$/;

/** What is wrong with what was typed, before any call. */
export function pincodeProblem(text: string): string | undefined {
  if (PINCODE.test(text)) return undefined;
  if (text.length === 6) return 'A pincode does not start with 0.';
  return 'Enter all 6 digits of the pincode, like 411001.';
}

export interface PlaceCheckProps {
  /** The level of the answer's heading: under the page's `h1`, or under the panel's `h2`. */
  headingLevel: 2 | 3;
  /** Puts the cursor in the field as it appears. */
  autoFocus?: boolean;
}

export function PlaceCheck({ headingLevel, autoFocus = false }: PlaceCheckProps) {
  const place = usePlace();
  const { asked, checking, problem, expired, stateCode, check } = place;
  const pincode = asked?.check.pincode;
  // What is typed here; without it the field shows the last pincode asked about, here or not.
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string>();
  // An ask takes the field as it starts, not as its answer comes: what is typed meanwhile stays, and
  // can be asked at once.
  const [seen, setSeen] = useState(checking);
  if (seen !== checking) {
    setSeen(checking);
    if (checking !== null) {
      setTyped(null);
      setWrong(undefined);
    }
  }
  // An answer that was here as this opened is not scrolled to; one that comes after it is.
  const [first] = useState({ asked, stateCode });
  const reveal = asked !== first.asked || stateCode !== first.stateCode;
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const text = typed ?? checking ?? problem?.pincode ?? pincode ?? '';
  const isAsking = checking !== null && text === checking;

  // Opened again after the cut-off passed: the person just came here, so it is asked again for them.
  const again = useRef(expired ? pincode : undefined);
  useEffect(() => {
    if (again.current !== undefined) void check(again.current);
    again.current = undefined;
  }, [check]);

  return (
    <div className="flex flex-col gap-6">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (isAsking) return;
          const wrongNow = pincodeProblem(text);
          setWrong(wrongNow);
          if (wrongNow !== undefined) {
            field.current?.focus();
            return;
          }
          // "Go" on a phone's keyboard: the focus leaves the field, so the keyboard goes and the
          // answer is not under it.
          if (window.matchMedia('(pointer: coarse)').matches) button.current?.focus();
          void check(text);
        }}
      >
        <FieldRow className="gap-x-3 gap-y-1.5 sm:grid-cols-[1fr_auto]">
          <TextField
            label="Pincode"
            description="The 6 digits of your delivery address."
            startIcon={<MapPointIcon size={20} />}
            inputMode="numeric"
            autoComplete="postal-code"
            autoFocus={autoFocus}
            inputRef={field}
            inputClassName="text-lg font-medium tracking-widest tabular-nums"
            value={text}
            onChange={(value) => {
              setTyped(value.replace(/\D/g, '').slice(0, 6));
              setWrong(undefined);
            }}
            {...(wrong === undefined ? {} : { errorMessage: wrong })}
          />
          <Button
            ref={button}
            type="submit"
            variant="gradient"
            size="lg"
            isPending={isAsking}
            className="mt-2 sm:col-start-2 sm:row-start-2 sm:mt-0 sm:self-start sm:px-8"
          >
            Check
          </Button>
        </FieldRow>
      </form>
      <Answer headingLevel={headingLevel} reveal={reveal} />
    </div>
  );
}

/** What the check says, in one sentence, for a screen reader: the visible answer is not read twice. */
function spoken(place: ReturnType<typeof usePlace>): string {
  const { asked, checking, problem, stateCode } = place;
  if (checking !== null) return `Checking ${checking}`;
  if (asked === null || problem !== null) return '';
  const { check } = asked;
  if (check.status === 'unknown') return `${check.pincode} is not a pincode we know.`;
  if (check.status === 'retired') return `${check.pincode} is not in use any more.`;
  const answer = stateOf(check, stateCode);
  if (answer === undefined) return `${check.pincode} is in more than one state. Choose yours.`;
  return answer.available
    ? `We deliver to ${check.pincode}.`
    : `Delivery to ${check.pincode} is unavailable.`;
}

function Answer({ headingLevel, reveal }: { headingLevel: 2 | 3; reveal: boolean }) {
  const place = usePlace();
  const { asked, problem, stateCode } = place;
  const answer = asked === null ? undefined : stateOf(asked.check, stateCode);
  const known = asked?.check.status === 'known' ? asked.check : undefined;
  return (
    <>
      <p role="status" className="sr-only">
        {spoken(place)}
      </p>
      {problem !== null ? (
        <Problem key={problem.pincode} />
      ) : asked === null ? null : (
        <div className="flex flex-col gap-6">
          {known !== undefined && known.states.length > 1 ? (
            <Rise key={known.pincode} reveal={reveal}>
              <WhichState check={known} />
            </Rise>
          ) : null}
          <AnimatePresence mode="wait" initial={false}>
            {asked.check.status !== 'known' ? (
              <Rise key={asked.check.pincode} reveal={reveal}>
                <NotAPincode pincode={asked.check.pincode} status={asked.check.status} />
              </Rise>
            ) : answer === undefined ? null : (
              <Rise key={`${asked.check.pincode}-${String(answer.state.code)}`} reveal={reveal}>
                <DeliveryAnswer
                  pincode={asked.check.pincode}
                  answer={answer}
                  at={asked.at}
                  headingLevel={headingLevel}
                />
              </Rise>
            )}
          </AnimatePresence>
        </div>
      )}
    </>
  );
}

/**
 * Its content comes up a little as it appears, and fades as it goes (DS-4.11). With `reveal` the
 * page, or the panel, scrolls just enough to show all of it.
 */
function Rise({ reveal, children }: { reveal: boolean; children: ReactNode }) {
  const preset = useMotionPreset();
  const still = useReducedMotionWish();
  const box = useRef<HTMLDivElement>(null);
  const wish = useRef({ reveal, still });
  useEffect(() => {
    if (!wish.current.reveal) return;
    box.current?.scrollIntoView({
      block: 'nearest',
      behavior: wish.current.still ? 'auto' : 'smooth',
    });
  }, []);
  return (
    <m.div
      ref={box}
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: preset.enter }}
      exit={{ opacity: 0, transition: preset.exit }}
    >
      {children}
    </m.div>
  );
}

/** The ask failed: what happened and "Try again", after the wait the server asked for (DS-6.6). */
function Problem() {
  const { problem, check } = usePlace();
  const left = useRetryCountdown(problem?.error.retryAfterSeconds);
  if (problem === null) return null;
  const { error, pincode } = problem;
  return (
    <Alert
      tone="error"
      live
      title={`We could not check ${pincode}`}
      action={
        <Button
          size="sm"
          variant="secondary"
          startIcon={<RefreshIcon size={16} />}
          isDisabled={left > 0}
          onPress={() => void check(pincode)}
        >
          {left > 0 ? `Try again in ${String(left)} s` : 'Try again'}
        </Button>
      }
    >
      {error.message}
      {error.requestId === undefined ? null : (
        <span className="mt-1 block text-sm">Ref: {error.requestId}</span>
      )}
    </Alert>
  );
}

function NotAPincode({ pincode, status }: { pincode: string; status: 'unknown' | 'retired' }) {
  return status === 'unknown' ? (
    <Alert tone="warning" title={`We don't know the pincode ${pincode}`}>
      Check the number and try again.
    </Alert>
  ) : (
    <Alert tone="warning" title={`${pincode} is not in use any more`}>
      Check the number, or enter the pincode your area has now.
    </Alert>
  );
}

/** A pincode at a border: its answer is of one state, so the person says which (D-016, D-046). */
function WhichState({ check }: { check: KnownPincode }) {
  const { stateCode, chooseState } = usePlace();
  return (
    <RadioGroup
      label="Which state is your address in?"
      description={`${check.pincode} is in more than one state, and each has its own delivery.`}
      look="cards"
      orientation="horizontal"
      value={stateCode === null ? null : String(stateCode)}
      onChange={(value) => {
        chooseState(Number(value));
      }}
    >
      {check.states.map(({ state, place }) => (
        <Radio
          key={state.code}
          value={String(state.code)}
          {...(place === null ? {} : { description: `${place.subDistrict}, ${place.district}` })}
        >
          {state.name}
        </Radio>
      ))}
    </RadioGroup>
  );
}

interface DeliveryAnswerProps {
  pincode: string;
  answer: StateAnswer;
  at: Date;
  headingLevel: 2 | 3;
}

/** One state's answer: we deliver, by when and for what fee; or delivery is unavailable. */
function DeliveryAnswer({ pincode, answer, at, headingLevel }: DeliveryAnswerProps) {
  const { expired, checking, check } = usePlace();
  const Heading = `h${String(headingLevel)}` as 'h2' | 'h3';
  const { available, delivery } = answer;
  return (
    <section
      className={cn(
        'flex flex-col gap-5 rounded-xl border p-5 wrap-anywhere',
        available ? 'border-success/40 bg-success-subtle/40' : 'border-border bg-surface-muted',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-10 shrink-0 items-center justify-center rounded-full',
            available
              ? 'bg-success text-success-foreground'
              : 'bg-neutral-subtle text-foreground-muted',
          )}
        >
          {available ? <SuccessIcon size={24} /> : <MapPointIcon size={24} />}
        </span>
        <div className="flex min-w-0 flex-col items-start gap-1">
          {available ? null : <Badge tone="neutral">Unavailable</Badge>}
          <Heading className="text-xl font-semibold text-balance text-foreground">
            {available ? `We deliver to ${pincode}` : `We don't deliver to ${pincode} yet`}
          </Heading>
          <p className="text-foreground-muted">{placeWords(answer)}</p>
        </div>
      </div>
      {!available ? (
        <p className="text-foreground-muted">
          Do you have another address, such as your work? Check its pincode too.
        </p>
      ) : delivery === null ? null : (
        <ul className="flex flex-col gap-4">
          {expired ? (
            <Line
              order={0}
              icon={<DeliveryIcon size={20} />}
              title="The delivery day has moved on"
              detail="Its cut-off passed while this page was open."
            >
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                isPending={checking !== null}
                onPress={() => void check(pincode)}
              >
                Check again
              </Button>
            </Line>
          ) : (
            <Line
              order={0}
              icon={<DeliveryIcon size={20} />}
              {...promiseLine(delivery.promise, at)}
            />
          )}
          <Line order={1} icon={<RupeeMark />} {...feeLine(delivery.fee)} />
          <Line
            order={2}
            icon={<WalletIcon size={20} />}
            {...paymentLine(delivery.payOnDelivery)}
          />
        </ul>
      )}
    </section>
  );
}

const RupeeMark = () => <span className="text-base font-semibold">₹</span>;

/** A fact of the delivery; the lines come up one after another. */
function Line({
  order,
  icon,
  title,
  detail,
  children,
}: DeliveryLine & { order: number; icon: ReactNode; children?: ReactNode }) {
  const preset = useMotionPreset();
  return (
    <m.li
      className="flex items-start gap-3"
      initial={{ opacity: 0, y: preset.rise }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { ...preset.enter, delay: (order + 1) * preset.stagger },
      }}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-brand-text shadow-xs"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col items-start">
        <p className="font-semibold text-foreground">{title}</p>
        <p className="text-sm text-foreground-muted">{detail}</p>
        {children}
      </div>
    </m.li>
  );
}

import type { UiError } from '@beautinique/frontend-api-client';
import { systemClock, type Clock } from '@beautinique/shared-clock';
import type { PincodeCheck } from '@beautinique/shared-contracts';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';

// Where the person wants a delivery (D-542 rule 3): the pincode they asked about, its answer and, in
// two states, the one they chose. One for the whole app, so the card on Home, the chip in the header
// and its panel always say the same. It lives in this tab's memory only: a reload forgets it, and
// nothing about the person is written on the device (SR-027).

export type KnownPincode = Extract<PincodeCheck, { status: 'known' }>;
/** What a pincode's check says of one of its states. */
export type StateAnswer = KnownPincode['states'][number];

/** The answer of the app's API to "do you deliver here?". */
export type CheckAnswer =
  | {
      ok: true;
      check: PincodeCheck;
      /** The server's time of the answer: what "today" is in its words. */
      at: Date;
      /** How long those words stay true; `null` when they have no day in them. */
      goodForMs: number | null;
    }
  | { ok: false; error: UiError };

export interface PlaceState {
  /** The pincode being asked about now. */
  checking: string | null;
  /** The last answer. */
  asked: { check: PincodeCheck; at: Date; goodForMs: number | null } | null;
  /** The answer's delivery day is from before its cut-off, or before midnight. */
  expired: boolean;
  /** The last ask, when it failed. */
  problem: { pincode: string; error: UiError } | null;
  /** The state chosen, for a pincode in more than one. */
  stateCode: number | null;
  /** The place the header shows: the last pincode with one clear state. */
  chosen: { pincode: string; answer: StateAnswer } | null;
}

export type PlaceAction =
  | { type: 'checking'; pincode: string }
  | { type: 'answered'; check: PincodeCheck; at: Date; goodForMs: number | null }
  | { type: 'failed'; pincode: string; error: UiError }
  | { type: 'stateChosen'; stateCode: number }
  | { type: 'expired' };

export const NOWHERE: PlaceState = Object.freeze({
  checking: null,
  asked: null,
  expired: false,
  problem: null,
  stateCode: null,
  chosen: null,
});

/** The state of a pincode that counts: its only one, or the one that was chosen. */
export function stateOf(check: PincodeCheck, stateCode: number | null): StateAnswer | undefined {
  if (check.status !== 'known') return undefined;
  return check.states.length === 1
    ? check.states[0]
    : check.states.find(({ state }) => state.code === stateCode);
}

export function placeReducer(state: PlaceState, action: PlaceAction): PlaceState {
  switch (action.type) {
    case 'checking':
      return { ...state, checking: action.pincode, problem: null };
    case 'answered': {
      const { check, at, goodForMs } = action;
      const { pincode } = check;
      // The same pincode again keeps the state that was chosen for it.
      const stateCode = state.asked?.check.pincode === pincode ? state.stateCode : null;
      const answer = stateOf(check, stateCode);
      return {
        checking: null,
        asked: { check, at, goodForMs },
        expired: false,
        problem: null,
        stateCode: answer === undefined ? null : stateCode,
        // A wrong number leaves the header's place as it was; the same place's new answer does not.
        chosen:
          answer === undefined
            ? state.chosen?.pincode === pincode
              ? null
              : state.chosen
            : { pincode, answer },
      };
    }
    case 'failed':
      return {
        ...state,
        checking: null,
        problem: { pincode: action.pincode, error: action.error },
      };
    case 'stateChosen': {
      const check = state.asked?.check;
      const answer = check === undefined ? undefined : stateOf(check, action.stateCode);
      if (check === undefined || answer === undefined) return state;
      return {
        ...state,
        stateCode: action.stateCode,
        chosen: { pincode: check.pincode, answer },
      };
    }
    case 'expired':
      return { ...state, expired: true };
  }
}

export interface Place extends PlaceState {
  /** Asks about a pincode; a newer ask makes an older one's answer not count. */
  check: (pincode: string) => Promise<void>;
  chooseState: (stateCode: number) => void;
}

const PlaceContext = createContext<Place | null>(null);

export function usePlace(): Place {
  const place = useContext(PlaceContext);
  if (place === null) throw new Error('usePlace needs a PlaceProvider above it.');
  return place;
}

export interface PlaceProviderProps {
  /** Asks the API about a pincode; it answers a failure too, and never throws. */
  ask: (pincode: string) => Promise<CheckAnswer>;
  /** @default the device's clock: only how much time passes is read from it. */
  clock?: Clock;
  children: ReactNode;
}

/** Keeps the place for everything under it, until the tab closes or loads again. */
export function PlaceProvider({ ask, clock = systemClock, children }: PlaceProviderProps) {
  const [state, dispatch] = useReducer(placeReducer, NOWHERE);
  const turn = useRef(0);

  const check = useCallback(
    async (pincode: string) => {
      turn.current += 1;
      const mine = turn.current;
      dispatch({ type: 'checking', pincode });
      const answer = await ask(pincode);
      if (mine !== turn.current) return;
      if (answer.ok) {
        const { check: found, at, goodForMs } = answer;
        dispatch({ type: 'answered', check: found, at, goodForMs });
      } else {
        dispatch({ type: 'failed', pincode, error: answer.error });
      }
    },
    [ask],
  );

  const chooseState = useCallback((stateCode: number) => {
    dispatch({ type: 'stateChosen', stateCode });
  }, []);

  // At the cut-off, or at midnight, the day in the answer is not true any more. A device that slept
  // runs its timers late, so the time is read again when the tab is seen again.
  const { asked } = state;
  useEffect(() => {
    if (asked?.goodForMs == null) return;
    const end = clock.now().getTime() + asked.goodForMs;
    const look = () => {
      if (clock.now().getTime() >= end) dispatch({ type: 'expired' });
    };
    const timer = window.setTimeout(look, asked.goodForMs);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [asked, clock]);

  const place = useMemo<Place>(
    () => ({ ...state, check, chooseState }),
    [state, check, chooseState],
  );
  return <PlaceContext value={place}>{children}</PlaceContext>;
}

/** "Haveli, Pune, Maharashtra", or the state alone where the data has no place for the pincode. */
export const placeWords = ({ place, state }: StateAnswer): string =>
  place === null ? state.name : `${place.subDistrict}, ${place.district}, ${place.state}`;

/** The short name of the place, for the header: "Pune". */
export const placeName = ({ place, state }: StateAnswer): string => place?.district ?? state.name;

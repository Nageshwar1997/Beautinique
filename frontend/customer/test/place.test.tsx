import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  NOWHERE,
  PlaceProvider,
  placeName,
  placeReducer,
  placeWords,
  usePlace,
  type CheckAnswer,
  type PlaceState,
} from '../src/place.tsx';
import { GOA, NOON, PUNE, answer, failure, known } from './utils/answers.ts';

const answered = (state: PlaceState, check: Parameters<typeof answer>[0]) =>
  placeReducer(state, { type: 'answered', check, at: NOON, goodForMs: null });

describe('the place (D-542 rule 3)', () => {
  it('is the last pincode with one clear state', () => {
    const pune = answered(NOWHERE, known('411001', PUNE));
    expect(pune.chosen).toEqual({ pincode: '411001', answer: PUNE });
    // A wrong number does not move it.
    expect(answered(pune, { status: 'unknown', pincode: '999999' }).chosen).toBe(pune.chosen);
    // An unserved one does: that is where the person wants it.
    expect(answered(pune, known('403512', GOA)).chosen?.pincode).toBe('403512');
    // The same pincode, gone since: no place.
    expect(answered(pune, { status: 'retired', pincode: '411001' }).chosen).toBeNull();
  });

  it('waits for the state of a border pincode, and keeps it when the pincode is asked again', () => {
    const border = answered(NOWHERE, known('416510', PUNE, GOA));
    expect(border.chosen).toBeNull();
    const goa = placeReducer(border, { type: 'stateChosen', stateCode: 30 });
    expect(goa.chosen).toEqual({ pincode: '416510', answer: GOA });
    expect(answered(goa, known('416510', PUNE, GOA))).toMatchObject({
      stateCode: 30,
      chosen: { answer: GOA },
    });
    // Another pincode, or the state gone from this one: it is asked again.
    expect(answered(goa, known('416511', PUNE, GOA)).stateCode).toBeNull();
    expect(
      answered(goa, known('416510', PUNE, { ...GOA, state: { code: 29, name: 'Karnataka' } })),
    ).toMatchObject({ stateCode: null, chosen: null });
    // A state the pincode is not in, or a choice with no answer, changes nothing.
    expect(placeReducer(border, { type: 'stateChosen', stateCode: 1 })).toBe(border);
    expect(placeReducer(NOWHERE, { type: 'stateChosen', stateCode: 27 })).toBe(NOWHERE);
  });

  it('keeps the last answer through a failure', () => {
    const pune = answered(NOWHERE, known('411001', PUNE));
    const { error } = failure() as Extract<CheckAnswer, { ok: false }>;
    const failed = placeReducer(pune, { type: 'failed', pincode: '403512', error });
    expect(failed).toMatchObject({ checking: null, problem: { pincode: '403512' } });
    expect(failed.chosen).toBe(pune.chosen);
    expect(placeReducer(failed, { type: 'checking', pincode: '403512' }).problem).toBeNull();
  });

  it('in words', () => {
    expect(placeWords(PUNE)).toBe('Haveli, Pune, Maharashtra');
    expect(placeWords({ ...PUNE, place: null })).toBe('Maharashtra');
    expect(placeName(PUNE)).toBe('Pune');
    expect(placeName({ ...PUNE, place: null })).toBe('Maharashtra');
  });
});

describe('PlaceProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOON });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const open = (ask: (pincode: string) => Promise<CheckAnswer>) =>
    renderHook(() => usePlace(), {
      wrapper: ({ children }) => <PlaceProvider ask={ask}>{children}</PlaceProvider>,
    }).result;

  it('is needed above usePlace', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => usePlace())).toThrow('PlaceProvider');
    vi.restoreAllMocks();
  });

  it('counts only the newest ask', async () => {
    const waits = new Map<string, (found: CheckAnswer) => void>();
    const place = open((pincode) => new Promise((resolve) => waits.set(pincode, resolve)));
    act(() => {
      void place.current.check('403512');
      void place.current.check('411001');
    });
    expect(place.current.checking).toBe('411001');
    await act(async () => {
      waits.get('411001')?.(answer(known('411001', PUNE)));
      waits.get('403512')?.(answer(known('403512', GOA)));
      await Promise.resolve();
    });
    expect(place.current).toMatchObject({ checking: null, chosen: { pincode: '411001' } });
  });

  it('knows when the delivery day is not true any more, also on a device that slept', async () => {
    const place = open(() => Promise.resolve(answer(known('411001', PUNE), 1_000)));
    await act(() => place.current.check('411001'));
    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(place.current.expired).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(place.current.expired).toBe(true);

    await act(() => place.current.check('411001'));
    expect(place.current.expired).toBe(false);
    // The timers stood still while it slept; the clock did not.
    vi.setSystemTime(NOON.getTime() + 60_000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(place.current.expired).toBe(true);
  });

  it('says a failed ask, and lets a state be chosen', async () => {
    const answers = [failure(), answer(known('416510', PUNE, GOA))];
    const place = open(() => Promise.resolve(answers.shift() ?? failure()));
    await act(() => place.current.check('416510'));
    expect(place.current.problem?.pincode).toBe('416510');
    await act(() => place.current.check('416510'));
    act(() => {
      place.current.chooseState(30);
    });
    expect(place.current.chosen?.answer).toEqual(GOA);
  });
});

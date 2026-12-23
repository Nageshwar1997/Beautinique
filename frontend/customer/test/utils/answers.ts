import type { UiError } from '@beautinique/frontend-api-client';
import type { PincodeCheck } from '@beautinique/shared-contracts';

import type { CheckAnswer, KnownPincode, StateAnswer } from '../../src/place.tsx';

// The API's answers about a pincode, as the gateway gives them (D-538 rule 6).

/** 12:00 in India on Wed, 23 Dec 2026. */
export const NOON = new Date('2026-12-23T06:30:00.000Z');

export const PUNE: StateAnswer = {
  state: { code: 27, name: 'Maharashtra' },
  place: { subDistrict: 'Haveli', district: 'Pune', state: 'Maharashtra' },
  available: true,
  delivery: {
    promise: { deliveryDay: '2026-12-26', orderBefore: '2026-12-23T08:30:00.000Z' },
    fee: { amount: 4900, freeFrom: 49900 },
    payOnDelivery: true,
  },
};

export const GOA: StateAnswer = {
  state: { code: 30, name: 'Goa' },
  place: { subDistrict: 'Pernem', district: 'North Goa', state: 'Goa' },
  available: false,
  delivery: null,
};

export const known = (pincode: string, ...states: StateAnswer[]): KnownPincode => ({
  status: 'known',
  pincode,
  states,
});

export const answer = (check: PincodeCheck, goodForMs: number | null = null): CheckAnswer => ({
  ok: true,
  check,
  at: NOON,
  goodForMs,
});

export const failure = (error: Partial<UiError> = {}): CheckAnswer => ({
  ok: false,
  error: {
    kind: 'offline',
    message: 'You are offline. Check your connection.',
    requestId: undefined,
    fieldErrors: {},
    retryAfterSeconds: undefined,
    canRetry: true,
    ...error,
  },
});

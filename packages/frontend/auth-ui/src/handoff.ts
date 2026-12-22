import { useEffect, useState } from 'react';

import { useStaffAuth, type SignInHandoff, type SignInNotice } from './config.tsx';

/** The note the last page left, taken once: read on the first render, forgotten after it. */
export function useHandoff(): SignInHandoff {
  const auth = useStaffAuth();
  const [handoff] = useState(() => auth.peekHandoff());
  useEffect(() => {
    auth.clearHandoff();
  }, [auth]);
  return handoff;
}

/** What the sign-in page says, and how, for each reason it opened. */
export const SIGN_IN_NOTICES: Readonly<
  Record<SignInNotice, { tone: 'success' | 'info' | 'warning'; text: string }>
> = Object.freeze({
  ready: { tone: 'success', text: 'Your account is ready. Sign in with your new password.' },
  reset: { tone: 'success', text: 'Your password is changed. Sign in with your new password.' },
  idle: {
    tone: 'info',
    text: 'For your security, you were signed out because nothing happened for a while.',
  },
  limit: { tone: 'info', text: 'Your session reached its time limit. Sign in again to go on.' },
  ended: { tone: 'info', text: 'Your session ended. Sign in again to go on.' },
  otherDevice: {
    tone: 'warning',
    text: 'You were signed out from another device. If that was not you, reset your password.',
  },
});

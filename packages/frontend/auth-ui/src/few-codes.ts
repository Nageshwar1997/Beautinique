import type { ToastQueue } from '@beautinique/frontend-components';
import { useNavigate } from 'react-router';

import { STAFF_AUTH_PATHS, useStaffAuth } from './config.tsx';
import { fewCodesMessage } from './recovery-codes.tsx';

// The last warning's toast of each app, across pages: the sign-in's and a step-up's are the same news.
const lastWarning = new WeakMap<ToastQueue, string>();

/**
 * After a sign-in or a step-up: with 3 recovery codes left or fewer, a toast that stays until it is
 * closed, with the way to the security page (D-504 rule 3). One at a time: a new one takes the
 * place of the last.
 */
export function useFewCodesWarning(): (left: number) => void {
  const { toasts } = useStaffAuth();
  const navigate = useNavigate();
  return (left) => {
    const title = fewCodesMessage(left);
    if (title === undefined) return;
    const last = lastWarning.get(toasts);
    if (last !== undefined) toasts.close(last);
    const id = toasts.add({
      title,
      tone: 'warning',
      action: {
        label: 'Make new codes',
        onAction: () => {
          void navigate(STAFF_AUTH_PATHS.security);
        },
      },
    });
    lastWarning.set(toasts, id);
  };
}

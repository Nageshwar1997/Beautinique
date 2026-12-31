import { resetApiState } from '@beautinique/frontend-api-client';
import { readReturnTo } from '@beautinique/frontend-app-shell';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';

import { AUTH_PATHS, useDashboardAuth } from './config.tsx';
import { markSignedOut } from './unfinished-sign-out.ts';

export interface OpenedSession {
  /**
   * The server has just opened a session: what another account left in memory goes, here and in the
   * other tabs (SR-095).
   */
  opened: () => Promise<void>;
  /** Opens the page the person came from (SR-021), never another host. */
  goOn: () => void;
}

/** What every last step of a sign-in does, whichever one it is. */
export function useOpenedSession(): OpenedSession {
  const auth = useDashboardAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const queryClient = useQueryClient();
  return {
    opened: async () => {
      await resetApiState(queryClient);
      auth.onClear();
      markSignedOut();
      auth.events.broadcastSignedOut();
    },
    goOn: () => {
      void navigate(readReturnTo(search, AUTH_PATHS.signIn), { replace: true });
    },
  };
}

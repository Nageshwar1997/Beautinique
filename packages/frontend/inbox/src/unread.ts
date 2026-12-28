import { useQuery } from '@tanstack/react-query';

import type { BoxRoutes } from './client.ts';

/** How often the bell asks again while the tab is seen (D-508 rule 4); a hidden tab waits. */
const POLL_MS = 60_000;

export interface UnreadOptions {
  /** Whether the person reads this inbox. */
  enabled: boolean;
  /** Asks again every minute while the tab is seen, for the bell. */
  poll?: boolean;
}

/** An inbox's unread count, for its tab and the header's bell. */
export function useUnread(route: BoxRoutes['unread'], { enabled, poll = false }: UnreadOptions) {
  return useQuery({
    ...route.query(),
    enabled,
    ...(poll ? { refetchInterval: POLL_MS } : {}),
  });
}

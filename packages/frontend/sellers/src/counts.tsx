import { useCan } from '@beautinique/frontend-authz';
import { Badge } from '@beautinique/frontend-components';
import { useQuery } from '@tanstack/react-query';

import { SELLERS_PERMISSION } from './address.ts';
import { useSellers } from './provider.tsx';

/** How often the numbers are asked again while the tab is seen, as the bell's is. */
const POLL_MS = 60_000;

/** How many wait: the applications, the appeals and the new states. */
export function useSellerCounts({ poll = false }: { poll?: boolean } = {}) {
  const { client } = useSellers();
  const reads = useCan(SELLERS_PERMISSION);
  return useQuery({
    ...client.sellerCounts.query(),
    enabled: reads,
    ...(poll ? { refetchInterval: POLL_MS } : {}),
  }).data;
}

/** The number in the menu (D-553 rule 5): what the person can answer, and nothing for who only reads. */
export function SellersBadge() {
  const { decides, appeals } = useSellers();
  const counts = useSellerCounts({ poll: decides !== null });
  if (counts === undefined || decides === null) return null;
  const waiting = counts.toCheck + counts.states + (appeals === null ? 0 : counts.appeals);
  return waiting === 0 ? null : (
    <Badge tone="brand">
      {waiting > 99 ? '99+' : waiting} <span className="sr-only">to answer</span>
    </Badge>
  );
}

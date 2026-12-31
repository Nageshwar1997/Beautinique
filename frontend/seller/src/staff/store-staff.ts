import {
  needsAuthenticator,
  STORE_ROLE_NAMES,
  STORE_ROLES,
  type StoreRole,
} from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import type { SellerClient } from '../client.ts';
import { useSellerClient } from '../seller.tsx';

// The staff of one's own store (D-554), as both tabs of its page read it: one answer has the people,
// the invites and how many more there may be.

export type StoreStaff = Awaited<ReturnType<SellerClient['storeStaff']>>;
export type StoreMember = StoreStaff['people'][number];
export type StoreInvite = StoreStaff['invites'][number];

export const useStoreStaff = () => useQuery(useSellerClient().storeStaff.query());

export function useReadStaffAgain(): () => Promise<void> {
  const client = useSellerClient();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: client.storeStaff.routeKey });
}

/** Their role is over: only a new one is left to give, until the account goes (D-554 rule 9). */
export const hasEnded = ({ keptUntil }: StoreMember) => keptUntil !== null;

/** The places that are taken: an invite holds one, and a role that ended does not (D-554 rule 5). */
export const placesTaken = ({ people, invites }: StoreStaff) =>
  people.filter((member) => !hasEnded(member)).length + invites.length;

const WORK: Readonly<Record<StoreRole, string>> = Object.freeze({
  catalogManager: 'The products: what is written of them, and their kinds.',
  dispatchInventory: 'Sending the goods to the warehouses.',
  sellerFinance: 'The statements and the payouts, to look at.',
  complianceQuality: 'Licences, the proof of claims, and labels.',
  sellerGrievanceOfficer: 'The answers to complaints about your products.',
});

/** The roles to choose from, each with its work and whether it needs an authenticator. */
export const ROLE_OPTIONS = STORE_ROLES.map((role) => ({
  value: role,
  label: STORE_ROLE_NAMES[role],
  description: needsAuthenticator(role) ? `${WORK[role]} Needs an authenticator app.` : WORK[role],
}));

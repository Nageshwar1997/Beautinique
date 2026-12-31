import type { sellerAccountsSchema } from '@beautinique/shared-contracts';
import type { output } from 'zod';

import type { Accounts } from './accounts.ts';
import type { Authenticators } from './authenticators.ts';
import type { StoreStaff } from './store-staff.ts';

/** The sellers on one page of the list. */
export const SELLERS_PAGE = 20;

export interface SellersQuery {
  /** A part of a name or of an email, in any case. */
  find?: string | undefined;
  /** The `next` of the page before. */
  cursor?: string | undefined;
}

export interface Sellers {
  /** The sellers' accounts, the newest first (D-551 rule 5): whose authenticator Master resets. */
  list(query: SellersQuery): Promise<output<typeof sellerAccountsSchema>>;
}

export const createSellers = ({
  accounts,
  authenticators,
  storeStaff,
}: {
  accounts: Pick<Accounts, 'page'>;
  authenticators: Pick<Authenticators, 'among'>;
  storeStaff: Pick<StoreStaff, 'rolesOf'>;
}): Sellers =>
  Object.freeze({
    async list({ find, cursor }: SellersQuery) {
      const found = await accounts.page({
        family: 'seller',
        find,
        before: cursor,
        limit: SELLERS_PAGE + 1,
      });
      const page = found.slice(0, SELLERS_PAGE);
      const last = found.length > SELLERS_PAGE ? page.at(-1) : undefined;
      const ids = page.map((account) => account._id.toHexString());
      const [withOne, storeRoleOf] = await Promise.all([
        authenticators.among(ids),
        storeStaff.rolesOf(ids),
      ]);
      return {
        sellers: page.map((account) => ({
          accountId: account._id.toHexString(),
          name: account.name ?? null,
          email: account.emailNorm,
          joinedAt: account.createdAt.toISOString(),
          storeRole: storeRoleOf.get(account._id.toHexString()) ?? null,
          authenticator: withOne.has(account._id.toHexString()),
        })),
        next: last?._id.toHexString() ?? null,
      };
    },
  });

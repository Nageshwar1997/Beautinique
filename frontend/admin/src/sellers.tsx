import { SellersPage } from '@beautinique/frontend-sellers';

export { ApplicationPage } from '@beautinique/frontend-sellers';

// Seller Ops' pages (D-553): a chunk of their own, as only they open them.

/** Who wants to sell, and who waits for an answer. */
export function Sellers() {
  return (
    <SellersPage about="Who wants to sell here. The one that waits the longest is the first; each gets an answer within 3 days." />
  );
}

import { ApplicationPage, SellersPage, SellersProvider } from '@beautinique/frontend-sellers';

import { useMasterClient } from './master.tsx';

// The sellers' applications for Master, to read only (D-553 rule 4): with no `answers` nothing is
// approved or sent back here, and a document is only named.

/** Who wants to sell here, who waits and who was approved. */
export function Applications() {
  return (
    <SellersProvider client={useMasterClient()}>
      <SellersPage about="Who wants to sell here, to read only: Seller Ops answers them in the Admin app." />
    </SellersProvider>
  );
}

/** One application. */
export function Application() {
  return (
    <SellersProvider client={useMasterClient()}>
      <ApplicationPage />
    </SellersProvider>
  );
}

/**
 * Every route of the contracts, which the gateway's manifest is made of (SR-032, D-492): a route
 * that is not here cannot be reached. The list lives in the contracts, where identity's session
 * also reads which permissions each app's routes ask for (D-498).
 */
export { CONTRACT_ROUTES } from '@beautinique/shared-contracts';

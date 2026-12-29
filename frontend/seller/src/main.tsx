// First: zod without eval, before any package makes a schema (see no-eval.ts).
import './no-eval.ts';
import { startDashboardApp } from '@beautinique/frontend-auth-ui';

import { APP, APP_NAME, HOST } from './app.ts';
import { createSellerClient } from './client.ts';
import { SELLER_PITCH } from './pitch.tsx';
import { sellerRoutes } from './routes.tsx';
import { SellerProvider } from './seller.tsx';
import './styles.css';

startDashboardApp({
  app: APP,
  appName: APP_NAME,
  host: HOST,
  pitch: SELLER_PITCH,
  appVersion: __BQ_APP_VERSION__,
  wakeUrl: __BQ_WAKE_URL__,
  createClient: createSellerClient,
  routes: sellerRoutes,
  Provider: SellerProvider,
});

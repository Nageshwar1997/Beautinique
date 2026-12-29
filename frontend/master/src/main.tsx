// First: zod without eval, before any package makes a schema (see no-eval.ts).
import './no-eval.ts';
import { startDashboardApp } from '@beautinique/frontend-auth-ui';

import { APP, APP_NAME, HOST } from './app.ts';
import { createMasterClient } from './client.ts';
import { MasterProvider } from './master.tsx';
import { MASTER_PITCH } from './pitch.tsx';
import { masterRoutes } from './routes.tsx';
import './styles.css';

startDashboardApp({
  app: APP,
  appName: APP_NAME,
  host: HOST,
  pitch: MASTER_PITCH,
  appVersion: __BQ_APP_VERSION__,
  wakeUrl: __BQ_WAKE_URL__,
  createClient: createMasterClient,
  routes: masterRoutes,
  Provider: MasterProvider,
});

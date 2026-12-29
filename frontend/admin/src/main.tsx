// First: zod without eval, before any package makes a schema (see no-eval.ts).
import './no-eval.ts';
import { startDashboardApp } from '@beautinique/frontend-auth-ui';

import { AdminProvider } from './admin.tsx';
import { APP, APP_NAME, HOST } from './app.ts';
import { createAdminClient } from './client.ts';
import { ADMIN_PITCH } from './pitch.tsx';
import { adminRoutes } from './routes.tsx';
import './styles.css';

startDashboardApp({
  app: APP,
  appName: APP_NAME,
  host: HOST,
  pitch: ADMIN_PITCH,
  appVersion: __BQ_APP_VERSION__,
  wakeUrl: __BQ_WAKE_URL__,
  createClient: createAdminClient,
  routes: adminRoutes,
  Provider: AdminProvider,
});

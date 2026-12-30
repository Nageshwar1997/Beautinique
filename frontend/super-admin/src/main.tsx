// First: zod without eval, before any package makes a schema (see no-eval.ts).
import './no-eval.ts';
import { startDashboardApp } from '@beautinique/frontend-auth-ui';

import { APP, APP_NAME, HOST } from './app.ts';
import { createSuperAdminClient } from './client.ts';
import { SUPER_ADMIN_PITCH } from './pitch.tsx';
import { superAdminRoutes } from './routes.tsx';
import { SuperAdminProvider } from './super-admin.tsx';
import './styles.css';

startDashboardApp({
  app: APP,
  appName: APP_NAME,
  host: HOST,
  pitch: SUPER_ADMIN_PITCH,
  appVersion: __BQ_APP_VERSION__,
  wakeUrl: __BQ_WAKE_URL__,
  createClient: createSuperAdminClient,
  routes: superAdminRoutes,
  Provider: SuperAdminProvider,
});

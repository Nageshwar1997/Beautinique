// First: zod without eval, before any package makes a schema (see no-eval.ts).
import './no-eval.ts';
import { startDashboardApp } from '@beautinique/frontend-auth-ui';

import { APP, APP_NAME, HOST } from './app.ts';
import { createSupportDeskClient } from './client.ts';
import { SUPPORT_DESK_PITCH } from './pitch.tsx';
import { supportDeskRoutes } from './routes.tsx';
import './styles.css';

startDashboardApp({
  app: APP,
  appName: APP_NAME,
  host: HOST,
  pitch: SUPPORT_DESK_PITCH,
  appVersion: __BQ_APP_VERSION__,
  wakeUrl: __BQ_WAKE_URL__,
  createClient: createSupportDeskClient,
  routes: supportDeskRoutes,
});

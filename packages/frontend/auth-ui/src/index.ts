// The sign-in and the session of the dashboard apps, staff and partner (D-498, D-504, D-551): the
// two sign-in steps, the first setup with its QR code, the password reset, the step-up, new recovery
// codes, sign-out and the session route that gives the shell its permissions and idle time; "My
// devices" (D-535), a card that every app can use; and the start of an app with the routes around
// its own pages (D-550). The sign-up is apart, in `@beautinique/frontend-auth-ui/sign-up`,
// for the apps that have one: its code is in no staff app.
export {
  DASHBOARD_APP_ROUTES,
  DASHBOARD_AUTH_ROUTES,
  DASHBOARD_REFRESH_ROUTE,
  SIGN_UP_ROUTES,
  createDashboardClient,
  type CurrentSession,
  type DashboardAppClient,
  type DashboardAuthClient,
  type DashboardAuthRoutes,
  type DashboardClientOptions,
  type DashboardClientParts,
  type SignUpClient,
} from './client.ts';
export {
  AUTH_PATHS,
  DashboardAuthProvider,
  useDashboardAuth,
  usePagesClient,
  type AuthPitch,
  type AuthPitchPoint,
  type SignInHandoff,
  type SignInNotice,
  type DashboardAuth,
  type DashboardAuthConfig,
  type DashboardAuthProviderProps,
} from './config.tsx';
export { dashboardFamilyOf, type DashboardFamily } from './family.ts';
export {
  SESSION_CHANNEL,
  createSessionEvents,
  type SessionEndCause,
  type SessionEvents,
  type SessionMessage,
} from './session-events.ts';
export { AuthPage, type AuthPageProps } from './auth-page.tsx';
export { CopyButton, type CopyButtonProps } from './copy-button.tsx';
export { LeaveGuard, type LeaveGuardProps } from './leave-guard.tsx';
export { SignInPage } from './sign-in.tsx';
export { RESEND_AFTER_MS } from './email-code.tsx';
export { ResetPasswordPage, MAX_CODES } from './reset-password.tsx';
export { SecurityPage } from './security.tsx';
export {
  MY_DEVICES_ROUTES,
  MyDevices,
  type MyDevicesClient,
  type MyDevicesProps,
} from './my-devices.tsx';
export {
  FEW_RECOVERY_CODES,
  RecoveryCodesView,
  fewCodesMessage,
  recoveryCodesText,
  type RecoveryCodesViewProps,
} from './recovery-codes.tsx';
export {
  STEP_UP_MARGIN_MS,
  StepUpCancelled,
  StepUpDialog,
  StepUpProvider,
  isStepUpCancelled,
  useStepUp,
  type StepUp,
  type StepUpDialogProps,
  type StepUpProviderProps,
} from './step-up.tsx';
export {
  DashboardSession,
  useDashboardSession,
  type SessionEnd,
  type DashboardSessionProps,
  type DashboardSessionValue,
} from './session.tsx';
export { dashboardAuthRoutes, dashboardSecurityRoute } from './routes.tsx';
export {
  dashboardAppRoutes,
  type DashboardAppParts,
  type DashboardAppRoutesOptions,
} from './app-routes.tsx';
export { startDashboardApp, type DashboardAppOptions } from './start.tsx';
export { DashboardSignInHelp, type DashboardSignInHelpProps } from './sign-in-help.tsx';

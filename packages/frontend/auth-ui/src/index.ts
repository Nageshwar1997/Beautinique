// The sign-in and the session of the staff apps (D-498, D-504): the two sign-in steps, the first
// setup with its QR code, the password reset, the step-up, new recovery codes, sign-out and the
// session route that gives the shell its permissions and idle time; "My devices" (D-535), a card
// that every app can use; and the start of a staff app with the routes around its own pages (D-550).
export {
  STAFF_APP_ROUTES,
  STAFF_AUTH_ROUTES,
  STAFF_REFRESH_ROUTE,
  createStaffClient,
  type CurrentSession,
  type StaffApp,
  type StaffAppClient,
  type StaffAuthClient,
  type StaffAuthRoutes,
  type StaffClientOptions,
  type StaffClientParts,
} from './client.ts';
export {
  STAFF_AUTH_PATHS,
  StaffAuthProvider,
  useStaffAuth,
  type AuthPitch,
  type AuthPitchPoint,
  type SignInHandoff,
  type SignInNotice,
  type StaffAuth,
  type StaffAuthConfig,
  type StaffAuthProviderProps,
} from './config.tsx';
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
export { ResetPasswordPage, RESEND_AFTER_MS, MAX_CODES } from './reset-password.tsx';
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
  StaffSession,
  useStaffSession,
  type SessionEnd,
  type StaffSessionProps,
  type StaffSessionValue,
} from './session.tsx';
export { staffAuthRoutes, staffSecurityRoute } from './routes.tsx';
export { staffAppRoutes, type StaffAppParts, type StaffAppRoutesOptions } from './app-routes.tsx';
export { startStaffApp, type StaffAppOptions } from './start.tsx';
export { StaffSignInHelp, type StaffSignInHelpProps } from './sign-in-help.tsx';

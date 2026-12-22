// The shell of every app (D-503, D-505): the root with its wake screen, banners and page titles,
// the staff layout with its permissions and idle warning, the error map, the error reporter, and the
// Credits and Help pages.
export {
  AppRoot,
  MAIN_ID,
  RouteAnnouncer,
  RouteError,
  SkipLink,
  StaffShell,
  useErrorReporter,
  type AppRootProps,
  type StaffShellProps,
} from './shell.tsx';
export {
  StaffLayout,
  SIDEBAR_STORAGE_KEY,
  isCurrent,
  type ShellAccount,
  type ShellNavItem,
  type StaffLayoutProps,
} from './staff-layout.tsx';
export {
  WAKE_PING,
  WAKE_TIMING,
  WakeGate,
  wakeProgress,
  type WakeGateProps,
  type WakePing,
  type WakeTiming,
} from './wake.tsx';
export {
  IDLE_TIMING,
  IdleWarning,
  IdleWatcher,
  SessionLimitNotice,
  type IdleEnd,
  type IdleTiming,
  type IdleWarningProps,
  type IdleWatcherProps,
  type SessionLimitNoticeProps,
} from './idle.tsx';
export {
  ACTIVITY_CHANNEL,
  ACTIVITY_EVENTS,
  ActivityProvider,
  createActivityTracker,
  useActivity,
  type ActivityMessage,
  type ActivityProviderProps,
  type ActivityTracker,
} from './activity.tsx';
export {
  ERROR_TITLES,
  ErrorState,
  NotFoundState,
  PermissionDenied,
  ReadProblem,
  RefCopy,
  useRetryCountdown,
  type ErrorStateProps,
  type NotFoundStateProps,
  type PermissionDeniedProps,
  type ReadProblemProps,
  type RefCopyProps,
} from './errors.tsx';
export { OfflineBanner, PausedBanner, UpdateBanner, type PausedBannerProps } from './banners.tsx';
export { createShellEvents, type ShellEvents, type ShellSignals } from './events.ts';
export { useOnline } from './online.ts';
export { pageTitle, routePermissions, type ShellRouteHandle } from './handle.ts';
export { RETURN_TO_PARAM, readReturnTo, safeReturnTo, signInPath } from './return-to.ts';
export { CreditsPage, FontCredits, type CreditsPageProps } from './credits.tsx';
export {
  Card,
  Choices,
  type CardProps,
  type ChoiceItem,
  type ChoicesProps,
} from './page-parts.tsx';
export { HelpPage, HelpTopic, type HelpPageProps, type HelpTopicProps } from './help-page.tsx';
export {
  LAPTOP_GATEWAY_ORIGIN,
  LIVE_GATEWAY_ORIGIN,
  SECURITY_REPORT_URL,
  SECURITY_TXT_PATH,
} from './hosting.ts';
export {
  createErrorReporter,
  routeTemplate,
  type ClientErrorReport,
  type ErrorReporter,
  type ErrorReporterOptions,
  type MatchLike,
  type ViolationLike,
} from './error-reporter.ts';
export { cleanErrorText } from './clean-text.ts';
export { THEME_BOOT_SCRIPT, THEME_BOOT_SCRIPT_HASH } from './theme-boot.ts';

// The art of the full-page states (D-511), for other pages of the brand such as the sign-in (D-516).
export {
  Compact,
  ErrorCode,
  PowderBackdrop,
  type CompactProps,
  type ErrorCodeProps,
} from './error-art.tsx';

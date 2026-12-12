// The shell of every app (D-503): the root with its wake screen, banners and page titles, the
// staff layout with its permissions and idle warning, the error map and the Credits page.
export {
  AppRoot,
  DemoStrip,
  MAIN_ID,
  RouteAnnouncer,
  RouteError,
  SkipLink,
  StaffShell,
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
  RefCopy,
  useRetryCountdown,
  type ErrorStateProps,
  type NotFoundStateProps,
  type PermissionDeniedProps,
  type RefCopyProps,
} from './errors.tsx';
export { OfflineBanner, PausedBanner, UpdateBanner, type PausedBannerProps } from './banners.tsx';
export { createShellEvents, type ShellEvents, type ShellSignals } from './events.ts';
export { useOnline } from './online.ts';
export { pageTitle, routePermissions, type ShellRouteHandle } from './handle.ts';
export { RETURN_TO_PARAM, readReturnTo, safeReturnTo, signInPath } from './return-to.ts';
export { CreditsPage, FontCredits, type CreditsPageProps } from './credits.tsx';
export { THEME_BOOT_SCRIPT, THEME_BOOT_SCRIPT_HASH } from './theme-boot.ts';

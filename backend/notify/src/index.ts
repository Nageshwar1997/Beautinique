// The notify service as the gateway joins it (docs/tasks/07-notify/TASK.md, D-482). Another
// service imports only `@beautinique/service-notify/facade` (docs/RULES.md CR-13).
export { notifyCollections } from './collections.ts';
export { EMAIL_TRANSPORTS, loadNotifyConfig, notifyConfig, type NotifyKeys } from './config.ts';
export {
  DEFAULT_CAPS,
  EMAIL_LINES,
  emailCapSettings,
  type EmailCaps,
  type EmailLine,
} from './email/caps.ts';
export { INBOX_FAKE } from './email/inbox.ts';
export type { QueuedEmail, QueuedTemplate, RecipientResolver } from './email/queued.ts';
export {
  createNotifyService,
  EMAIL_RECORD_DAYS,
  IDENTITY_NOT_JOINED,
  openNotifyService,
  QUEUED_TEMPLATES,
  type NotifyService,
  type NotifyServiceOptions,
  type OpenNotifyDeps,
} from './service.ts';

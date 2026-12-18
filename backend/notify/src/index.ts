// The notify service as the gateway joins it (docs/tasks/07-notify/TASK.md, D-482). Another
// service imports only `@beautinique/service-notify/facade` (docs/RULES.md CR-13).
export { ALERT_KIND_NAMES, ALERT_KINDS, type AlertKindName } from './alerts/kinds.ts';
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
export type {
  EmailRecipient,
  QueuedEmail,
  QueuedTemplate,
  RecipientResolver,
} from './email/queued.ts';
export type { AccountItem } from './inbox/inbox.ts';
export { PUSH_FAKE, PUSH_TRANSPORTS, type PushTransport } from './push/transport.ts';
export { generateVapidKeys } from './push/webpush.ts';
export {
  createNotifyService,
  EMAIL_RECORD_DAYS,
  NOTIFY_SUBSCRIPTIONS,
  openNotifyService,
  pushOf,
  QUEUED_TEMPLATES,
  transportOf,
  type NotifyService,
  type NotifyServiceOptions,
  type OpenNotifyDeps,
} from './service.ts';

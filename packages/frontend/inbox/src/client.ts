import type { ApiClient, ApiMethod } from '@beautinique/frontend-api-client';
import { notifyRoutes } from '@beautinique/shared-contracts';

/**
 * The routes of a person's own inbox (D-549): an app that shows it spreads them into its client.
 */
export const INBOX_ROUTES = Object.freeze({
  inbox: notifyRoutes.inbox.list,
  inboxUnread: notifyRoutes.inbox.unreadCount,
  inboxRead: notifyRoutes.inbox.markRead,
});

/** The client of an app with an inbox of the person's own. */
export type InboxClient = ApiClient<typeof INBOX_ROUTES>;

/** One item of an inbox, as the server words it. */
export type InboxItem = Awaited<ReturnType<InboxClient['inbox']>>['items'][number];

type Inbox = typeof notifyRoutes.inbox;
type AlertInbox = typeof notifyRoutes.opsInbox | typeof notifyRoutes.securityInbox;
type Method<Of extends Inbox | AlertInbox, Name extends keyof Inbox> = Of extends unknown
  ? ApiMethod<Of[Name]>
  : never;

/** A page of an inbox, its unread count and one item read: the person's own, or an alert box. */
export interface BoxRoutes {
  list: Method<Inbox | AlertInbox, 'list'>;
  unread: Method<Inbox | AlertInbox, 'unreadCount'>;
  read: Method<Inbox | AlertInbox, 'markRead'>;
}

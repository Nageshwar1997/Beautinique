import { notifyPermissions } from '@beautinique/shared-contracts';

/** The address of the Inbox page, in every app that has one. */
export const INBOX_PATH = '/inbox';

/** Who has an inbox of their own: the page, its nav item and its bell. */
export const INBOX_PERMISSION = notifyPermissions.inboxRead.name;

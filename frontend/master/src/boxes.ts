import type { PermissionName } from '@beautinique/frontend-authz';
import { INBOX_PATH, type BoxRoutes } from '@beautinique/frontend-inbox';
import { notifyPermissions, type AlertBox } from '@beautinique/shared-contracts';

import type { MasterClient } from './client.ts';

// The owner's two boxes of alerts (D-483, D-508): their names, who reads them and their routes.

export interface Box {
  id: AlertBox;
  label: string;
  permission: PermissionName;
}

/** In the order of the tabs. Whoever reads Security reads Ops too (D-142 rule 6, SR-078). */
export const BOXES: readonly Box[] = Object.freeze([
  { id: 'ops', label: 'Ops', permission: notifyPermissions.opsInboxRead.name },
  { id: 'security', label: 'Security', permission: notifyPermissions.securityInboxRead.name },
]);

/** The Inbox page and its nav item: the Ops box's reader, who is everyone with a box. */
export const INBOX_PERMISSION = notifyPermissions.opsInboxRead.name;

/** A page of the box, its unread count and one item read. */
export function boxRoutes(client: MasterClient, box: AlertBox): BoxRoutes {
  return box === 'ops'
    ? { list: client.opsInbox, unread: client.opsUnread, read: client.opsRead }
    : { list: client.securityInbox, unread: client.securityUnread, read: client.securityRead };
}

/** The Inbox at a box and a filter, as its address says them (DS-5.6). */
export function inboxHref(box: AlertBox, open: boolean): string {
  return `${INBOX_PATH}?box=${box}${open ? '&state=open' : ''}`;
}

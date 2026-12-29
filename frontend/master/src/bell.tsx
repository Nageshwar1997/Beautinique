import { usePermissions } from '@beautinique/frontend-authz';
import { InboxBell, useUnread } from '@beautinique/frontend-inbox';
import { notifyPermissions } from '@beautinique/shared-contracts';

import { INBOX_PERMISSION } from './boxes.ts';
import { useMasterClient } from './master.tsx';

/**
 * The header's bell (D-508 rule 4): the unread items of both boxes, asked every 60 seconds while the
 * tab is seen; it opens the Inbox.
 */
export function BoxesBell() {
  const permissions = usePermissions();
  const client = useMasterClient();
  const ops = useUnread(client.opsUnread, {
    enabled: permissions.can(notifyPermissions.opsInboxRead.name),
    poll: true,
  });
  const security = useUnread(client.securityUnread, {
    enabled: permissions.can(notifyPermissions.securityInboxRead.name),
    poll: true,
  });
  if (!permissions.can(INBOX_PERMISSION)) return null;
  return <InboxBell unread={(ops.data?.unread ?? 0) + (security.data?.unread ?? 0)} />;
}

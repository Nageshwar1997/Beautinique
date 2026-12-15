import { usePermissions } from '@beautinique/frontend-authz';
import { IconButton, useMotionPreset } from '@beautinique/frontend-components';
import { NotificationsIcon } from '@beautinique/frontend-icons';
import { notifyPermissions } from '@beautinique/shared-contracts';
import { m } from 'motion/react';
import { useNavigate } from 'react-router';

import { INBOX_PERMISSION } from './boxes.ts';
import { useUnread } from './inbox.tsx';

// The header's bell (D-508 rule 4): the unread items of both boxes, asked every 60 seconds while the
// tab is seen; it opens the Inbox.

/** A count past this shows as "99+". */
const SHOWN_MAX = 99;

function Count({ unread }: { unread: number }) {
  const preset = useMotionPreset();
  if (unread === 0) return null;
  // One count at a time: a new one pops in place and the old goes at once. Two counts on their way in
  // and out ("811") would not be the button's name ("Inbox, 11 unread"), which axe rightly refuses.
  return (
    <m.span
      key={unread}
      aria-hidden="true"
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1, transition: preset.pop }}
      className="absolute -inset-e-2 -top-1.5 inline-flex min-w-4.5 items-center justify-center rounded-full bg-error px-1 text-[0.6875rem] leading-4.5 font-semibold text-error-foreground"
    >
      {unread > SHOWN_MAX ? `${String(SHOWN_MAX)}+` : unread}
    </m.span>
  );
}

export function InboxBell() {
  const permissions = usePermissions();
  const navigate = useNavigate();
  const ops = useUnread('ops', permissions.can(notifyPermissions.opsInboxRead.name), true);
  const security = useUnread(
    'security',
    permissions.can(notifyPermissions.securityInboxRead.name),
    true,
  );
  if (!permissions.can(INBOX_PERMISSION)) return null;
  const unread = (ops.data?.unread ?? 0) + (security.data?.unread ?? 0);
  return (
    <IconButton
      variant="ghost"
      label={unread === 0 ? 'Inbox' : `Inbox, ${String(unread)} unread`}
      icon={
        <>
          <NotificationsIcon size={20} />
          <Count unread={unread} />
        </>
      }
      onPress={() => void navigate('/inbox')}
    />
  );
}

import { useCan } from '@beautinique/frontend-authz';
import { IconButton, useMotionPreset } from '@beautinique/frontend-components';
import { NotificationsIcon } from '@beautinique/frontend-icons';
import { m } from 'motion/react';
import { useNavigate } from 'react-router';

import { INBOX_PATH, INBOX_PERMISSION } from './address.ts';
import { useInboxClient } from './provider.tsx';
import { useUnread } from './unread.ts';

/** A count past this shows as "99+". */
const SHOWN_MAX = 99;

// The badge and the button's name say the same count, so whoever speaks what they see is understood
// (WCAG 2.5.3): "99+" on a button named "Inbox, 120 unread" is not in its name, and axe refuses it.
const shownOf = (unread: number) => (unread > SHOWN_MAX ? `${String(SHOWN_MAX)}+` : String(unread));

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
      {shownOf(unread)}
    </m.span>
  );
}

/** The header's bell (D-508 rule 4): it says how many items are not read, and opens the Inbox. */
export function InboxBell({ unread }: { unread: number }) {
  const navigate = useNavigate();
  return (
    <IconButton
      variant="ghost"
      label={unread === 0 ? 'Inbox' : `Inbox, ${shownOf(unread)} unread`}
      icon={
        <>
          <NotificationsIcon size={20} />
          <Count unread={unread} />
        </>
      }
      onPress={() => void navigate(INBOX_PATH)}
    />
  );
}

/** The bell of the person's own inbox (D-549 rule 4), asked every minute while the tab is seen. */
export function OwnInboxBell() {
  const reads = useCan(INBOX_PERMISSION);
  const unread = useUnread(useInboxClient().inboxUnread, { enabled: reads, poll: true });
  return reads ? <InboxBell unread={unread.data?.unread ?? 0} /> : null;
}

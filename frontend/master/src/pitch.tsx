import type { AuthPitch } from '@beautinique/frontend-auth-ui';
import { MonitorIcon, NotificationsIcon, SecurityIcon } from '@beautinique/frontend-icons';

/** Master on the brand panel of its sign-in pages (D-516). */
export const MASTER_PITCH: AuthPitch = {
  headline: 'Run Beautinique from one place.',
  points: [
    {
      icon: <MonitorIcon size={20} />,
      title: 'Ops at a glance',
      text: 'Every service, its jobs and its dead letters on one page.',
    },
    {
      icon: <NotificationsIcon size={20} />,
      title: 'Alerts on every device',
      text: 'Push, email and the inbox, the gravest first.',
    },
    {
      icon: <SecurityIcon size={20} />,
      title: 'Every act on record',
      text: 'An audit trail that no one can rewrite.',
    },
  ],
};

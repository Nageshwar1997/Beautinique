import type { AuthPitch } from '@beautinique/frontend-auth-ui';
import { HomeIcon, MapPointIcon, SecurityIcon } from '@beautinique/frontend-icons';

/** Admin on the brand panel of its sign-in pages (D-516). */
export const ADMIN_PITCH: AuthPitch = {
  headline: 'Your sub-district, in one place.',
  points: [
    {
      icon: <HomeIcon size={20} />,
      title: 'Hubs you can trust',
      text: 'A hub goes live only once its staff are in.',
    },
    {
      icon: <MapPointIcon size={20} />,
      title: 'Every pincode in place',
      text: 'Each pincode reaches the right hub, and the doubtful ones wait for a look.',
    },
    {
      icon: <SecurityIcon size={20} />,
      title: 'Every act on record',
      text: 'An audit trail that no one can rewrite.',
    },
  ],
};

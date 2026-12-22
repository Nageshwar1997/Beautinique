import type { AuthPitch } from '@beautinique/frontend-auth-ui';
import { HomeIcon, MapPointIcon, SecurityIcon } from '@beautinique/frontend-icons';

/** Super Admin on the brand panel of its sign-in pages (D-516). */
export const SUPER_ADMIN_PITCH: AuthPitch = {
  headline: 'Your district, in one place.',
  points: [
    {
      icon: <HomeIcon size={20} />,
      title: 'One warehouse, ready',
      text: 'A district goes live only once its warehouse and its staff are in.',
    },
    {
      icon: <MapPointIcon size={20} />,
      title: 'Every hub in sight',
      text: 'Which sub-districts are live, and what each of the others still needs.',
    },
    {
      icon: <SecurityIcon size={20} />,
      title: 'Every act on record',
      text: 'An audit trail that no one can rewrite.',
    },
  ],
};

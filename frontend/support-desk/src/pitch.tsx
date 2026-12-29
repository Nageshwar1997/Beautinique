import type { AuthPitch } from '@beautinique/frontend-auth-ui';
import { OrdersIcon, SecurityIcon, WalletIcon } from '@beautinique/frontend-icons';

/** Support Desk on the brand panel of its sign-in pages (D-516). */
export const SUPPORT_DESK_PITCH: AuthPitch = {
  headline: 'Every complaint gets an answer.',
  points: [
    {
      icon: <OrdersIcon size={20} />,
      title: 'Each case with its proof',
      text: 'Returns, claims and appeals, decided on what the photos and the order show.',
    },
    {
      icon: <WalletIcon size={20} />,
      title: 'Refunds within a limit',
      text: 'What is over your limit goes to the Support Lead.',
    },
    {
      icon: <SecurityIcon size={20} />,
      title: 'Every act on record',
      text: 'An audit trail that no one can rewrite.',
    },
  ],
};

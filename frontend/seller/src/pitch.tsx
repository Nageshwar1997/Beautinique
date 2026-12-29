import type { AuthPitch } from '@beautinique/frontend-auth-ui';
import { DeliveryIcon, SecurityIcon, WalletIcon } from '@beautinique/frontend-icons';

/** Seller on the brand panel of its sign-in pages (D-516). */
export const SELLER_PITCH: AuthPitch = {
  headline: 'Sell beauty that people can trust.',
  points: [
    {
      icon: <SecurityIcon size={20} />,
      title: 'Checked once, trusted after',
      text: 'We check your brand before it sells, so buyers know that every seller here is real.',
    },
    {
      icon: <DeliveryIcon size={20} />,
      title: 'You make it, we move it',
      text: 'Send your stock to our warehouse. We pack each order and take it to the door.',
    },
    {
      icon: <WalletIcon size={20} />,
      title: 'Every rupee explained',
      text: 'Each sale, fee and payout on one statement.',
    },
  ],
};

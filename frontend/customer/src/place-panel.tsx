import { Dialog, Sheet } from '@beautinique/frontend-components';
import { useSyncExternalStore } from 'react';

import { PlaceCheck } from './place-check.tsx';
import { usePlace } from './place.tsx';

const PHONE = '(max-width: 639px)';

function watchPhone(onChange: () => void): () => void {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

const isPhone = () => window.matchMedia(PHONE).matches;

export interface PlacePanelProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The check of a pincode over any page: a sheet from the bottom on a phone, else a dialog. */
export function PlacePanel(props: PlacePanelProps) {
  const phone = useSyncExternalStore(watchPhone, isPhone, () => false);
  const { asked } = usePlace();
  const panel = {
    ...props,
    title: 'Where do you want it delivered?',
    description: 'See the delivery day and the fee for your pincode.',
    // With an answer already there the panel shows it, and no keyboard comes up over it.
    children: <PlaceCheck headingLevel={3} autoFocus={asked === null} />,
  };
  return phone ? <Sheet side="bottom" {...panel} /> : <Dialog {...panel} />;
}

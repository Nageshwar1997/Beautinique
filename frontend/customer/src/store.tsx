import { MAIN_ID, StoreLayout, type StoreNavItem } from '@beautinique/frontend-app-shell';
import { Button } from '@beautinique/frontend-components';
import {
  CartIcon,
  HomeIcon,
  MapPointIcon,
  OrdersIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ComponentType,
} from 'react';
import { Outlet, useNavigate } from 'react-router';

import type { PlacePanelProps } from './place-panel.tsx';
import { placeName, usePlace } from './place.tsx';

/** The four tabs (D-542 rule 7). Categories come with the products, in a menu of the header. */
export const NAV: readonly StoreNavItem[] = [
  { id: 'home', label: 'Home', href: '/', icon: <HomeIcon size={24} /> },
  { id: 'orders', label: 'Orders', href: '/orders', icon: <OrdersIcon size={24} /> },
  { id: 'cart', label: 'Cart', href: '/cart', icon: <CartIcon size={24} /> },
  { id: 'account', label: 'Account', href: '/account', icon: <UserIcon size={24} /> },
];

const OpenPanelContext = createContext<() => void>(() => undefined);

/** Opens the check of a pincode over the page, from any page. */
export const useOpenPlacePanel = () => useContext(OpenPanelContext);

const loadPanel = () => import('./place-panel.tsx');

/** The layout route of the store: header, tabs, footer, and the panel the header's place opens. */
export function Store() {
  const navigate = useNavigate();
  const [isOpen, setOpen] = useState(false);
  const [Panel, setPanel] = useState<ComponentType<PlacePanelProps> | null>(null);

  // The panel is not in the first load. It comes quietly once the store is up, so it opens at once.
  useEffect(() => {
    loadPanel().then(
      (module) => {
        setPanel(() => module.PlacePanel);
      },
      () => undefined,
    );
  }, []);

  const open = useCallback(() => {
    loadPanel().then(
      (module) => {
        setPanel(() => module.PlacePanel);
        setOpen(true);
      },
      // It cannot come (the network is away): Home has the same check, already loaded or not.
      () => void navigate('/'),
    );
  }, [navigate]);

  return (
    <OpenPanelContext value={open}>
      <StoreLayout
        nav={NAV}
        controls={<PlaceChip onPress={open} />}
        creditsHref="/credits"
        mainId={MAIN_ID}
      >
        <Outlet />
      </StoreLayout>
      {Panel === null ? null : <Panel isOpen={isOpen} onOpenChange={setOpen} />}
    </OpenPanelContext>
  );
}

/** Where it is delivered, on every page: "411001, Pune", or a way to say it. */
function PlaceChip({ onPress }: { onPress: () => void }) {
  const { chosen } = usePlace();
  const words =
    chosen === null ? 'Check delivery' : `${chosen.pincode}, ${placeName(chosen.answer)}`;
  return (
    <Button
      size="sm"
      variant="outline"
      onPress={onPress}
      {...(chosen === null ? {} : { 'aria-label': `Delivery to ${words}` })}
      className="max-w-full min-w-0 shrink rounded-full px-3 [&>span]:min-w-0"
      startIcon={<MapPointIcon size={16} />}
    >
      <span className="truncate">{words}</span>
    </Button>
  );
}

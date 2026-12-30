// The icons this package copies (D-350, D-476): our name, by meaning, and its source in an Iconify
// set. Solar's linear style first, then Lucide (DESIGN DS-7.1). To add one: put it here, then run
// `npm run icons:copy -w @beautinique/frontend-icons` and commit the files it writes.
export interface IconEntry {
  /** Kebab case; the file is `src/icons/<name>.tsx` and the export `<Name>Icon`. */
  name: string;
  /** `<set prefix>:<icon name>` as icones.js.org shows it. */
  source: string;
}

export const ICON_LIST: readonly IconEntry[] = [
  // Navigation and actions.
  { name: 'close', source: 'solar:close-linear' },
  { name: 'menu', source: 'solar:hamburger-menu-linear' },
  { name: 'chevron-up', source: 'solar:alt-arrow-up-linear' },
  { name: 'chevron-down', source: 'solar:alt-arrow-down-linear' },
  { name: 'chevron-left', source: 'solar:alt-arrow-left-linear' },
  { name: 'chevron-right', source: 'solar:alt-arrow-right-linear' },
  { name: 'back', source: 'solar:arrow-left-linear' },
  { name: 'check', source: 'solar:check-linear' },
  { name: 'plus', source: 'solar:add-linear' },
  { name: 'minus', source: 'solar:minus-linear' },
  { name: 'search', source: 'solar:magnifier-linear' },
  { name: 'copy', source: 'solar:copy-linear' },
  { name: 'refresh', source: 'solar:refresh-linear' },
  { name: 'external-link', source: 'solar:arrow-right-up-linear' },
  // Password fields.
  { name: 'eye', source: 'solar:eye-linear' },
  { name: 'eye-off', source: 'solar:eye-off-linear' },
  // Status, always next to words (DS-2.7, DS-6.6, DS-8.8).
  { name: 'info', source: 'solar:info-circle-linear' },
  { name: 'success', source: 'solar:check-circle-linear' },
  { name: 'warning', source: 'solar:danger-triangle-linear' },
  { name: 'error', source: 'solar:danger-circle-linear' },
  // Theme menu.
  { name: 'sun', source: 'solar:sun-2-linear' },
  { name: 'moon', source: 'solar:moon-linear' },
  { name: 'monitor', source: 'solar:monitor-linear' },
  // App shell.
  { name: 'home', source: 'solar:home-2-linear' },
  { name: 'user', source: 'solar:user-rounded-linear' },
  { name: 'settings', source: 'solar:settings-linear' },
  { name: 'notifications', source: 'solar:bell-linear' },
  { name: 'sign-out', source: 'solar:logout-2-linear' },
  { name: 'offline', source: 'lucide:wifi-off' },
  { name: 'help', source: 'solar:question-circle-linear' },
  // Sign-in, codes and step-up.
  { name: 'mail', source: 'solar:letter-linear' },
  { name: 'lock', source: 'solar:lock-keyhole-minimalistic-linear' },
  { name: 'security', source: 'solar:shield-check-linear' },
  { name: 'key', source: 'solar:key-minimalistic-linear' },
  // Fields and pickers.
  { name: 'calendar', source: 'solar:calendar-linear' },
  // A phone beside a computer, in "My devices" (D-535).
  { name: 'smartphone', source: 'solar:smartphone-linear' },
  // Places: Master's Locations page (D-528).
  { name: 'map-point', source: 'solar:map-point-linear' },
  { name: 'map', source: 'solar:map-linear' },
  // The Customer app: its tabs, and what a delivery is (D-542).
  { name: 'orders', source: 'solar:box-linear' },
  { name: 'cart', source: 'solar:cart-large-2-linear' },
  { name: 'delivery', source: 'solar:delivery-linear' },
  { name: 'wallet', source: 'solar:wallet-linear' },
  // A file that a person adds: the upload field (DS-6.2).
  { name: 'upload', source: 'solar:upload-minimalistic-linear' },
  { name: 'document', source: 'solar:document-text-linear' },
  { name: 'image', source: 'solar:gallery-linear' },
  { name: 'delete', source: 'solar:trash-bin-minimalistic-linear' },
  // The parts of a seller's application (D-552).
  { name: 'business', source: 'solar:buildings-2-linear' },
  { name: 'brand', source: 'solar:tag-linear' },
  { name: 'tax', source: 'solar:bill-list-linear' },
  { name: 'phone', source: 'solar:phone-linear' },
  { name: 'agreement', source: 'solar:pen-new-square-linear' },
  { name: 'waiting', source: 'solar:clock-circle-linear' },
];

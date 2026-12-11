import {
  ChevronRightIcon,
  CopyIcon,
  LockIcon,
  MailIcon,
  NotificationsIcon,
  PlusIcon,
  RefreshIcon,
  SettingsIcon,
  SignOutIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import type { MotionFamily } from '@beautinique/frontend-styles';
import { PlaygroundSection, PlaygroundShell } from '@beautinique/frontend-test-utils/playground';
import { StrictMode, useId, useState } from 'react';
import { createRoot } from 'react-dom/client';

import {
  Alert,
  Badge,
  Button,
  Checkbox,
  CodeInput,
  ColorPicker,
  ComboBox,
  DatePicker,
  DateRangePicker,
  Dialog,
  DialogTrigger,
  Divider,
  HierarchySelect,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuSection,
  MenuSeparator,
  MenuTrigger,
  PasswordField,
  Popover,
  ProgressBar,
  Radio,
  RadioGroup,
  Select,
  Sheet,
  Skeleton,
  Spinner,
  TextField,
  ToastRegion,
  ThemeToggle,
  Tooltip,
  TooltipTrigger,
  UiProvider,
  createToastQueue,
  todayInIndia,
  type DateRange,
  type HierarchyOption,
  type PickerOption,
} from '../src/index.ts';
import './styles.css';

const LINKS = [
  { href: '/', label: 'Components' },
  { href: '/shell.html', label: 'Master shell mock' },
];

const toasts = createToastQueue();

const FAMILIES: readonly { value: MotionFamily; label: string }[] = [
  { value: 'customer', label: 'Customer' },
  { value: 'partner', label: 'Partner' },
  { value: 'staff', label: 'Staff' },
];

function FamilyChoice({
  family,
  onChange,
}: {
  family: MotionFamily;
  onChange: (family: MotionFamily) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="mb-2 text-sm font-medium text-foreground-muted">
        Motion of the app family (DESIGN §5)
      </legend>
      {FAMILIES.map((choice) => (
        <label
          key={choice.value}
          className="cursor-pointer rounded-full border border-border-strong px-3 py-1 text-sm font-medium transition-colors duration-fast has-checked:border-brand has-checked:bg-brand has-checked:text-brand-foreground has-focus-visible:focus-ring"
        >
          <input
            type="radio"
            name={name}
            value={choice.value}
            className="sr-only"
            checked={family === choice.value}
            onChange={() => {
              onChange(choice.value);
            }}
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
}

function Buttons() {
  const [pending, setPending] = useState(false);
  const press = () => {
    setPending(true);
    window.setTimeout(() => {
      setPending(false);
    }, 1500);
  };
  return (
    <PlaygroundSection title="Buttons">
      <div className="flex flex-col gap-6">
        {(['sm', 'md', 'lg'] as const).map((size) => (
          <div key={size} className="flex flex-wrap items-center gap-3">
            <Button size={size} variant="gradient">
              Gradient
            </Button>
            <Button size={size}>Primary</Button>
            <Button size={size} variant="secondary">
              Secondary
            </Button>
            <Button size={size} variant="outline">
              Outline
            </Button>
            <Button size={size} variant="ghost">
              Ghost
            </Button>
            <Button size={size} variant="destructive">
              Delete
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="gradient"
            size="lg"
            endIcon={<ChevronRightIcon size={20} />}
            isPending={pending}
            onPress={press}
          >
            Continue
          </Button>
          <Button isPending={pending} onPress={press}>
            {pending ? 'Saving' : 'Save changes'}
          </Button>
          <Button variant="outline" isDisabled>
            Disabled
          </Button>
          <Button variant="secondary" startIcon={<PlusIcon size={20} />}>
            Add product
          </Button>
          <IconButton label="Refresh" icon={<RefreshIcon size={20} />} />
          <IconButton label="Settings" icon={<SettingsIcon size={20} />} variant="outline" />
          <IconButton label="Add" icon={<PlusIcon size={20} />} variant="gradient" size="lg" />
          <IconButton label="Copy" icon={<CopyIcon size={16} />} size="sm" isPending={pending} />
          <ThemeToggle variant="outline" />
        </div>
        <Button fullWidth variant="outline">
          Full width
        </Button>
      </div>
    </PlaygroundSection>
  );
}

function Content() {
  return (
    <PlaygroundSection title="Links, badges and dividers">
      <div className="flex flex-col gap-4">
        <p>
          Read the <Link href="#terms">terms of sale</Link> before you publish, or open the{' '}
          <Link href="https://example.com" target="_blank">
            help centre
          </Link>
          .
        </p>
        <div className="flex flex-wrap gap-4">
          <Link href="#forgot" variant="standalone">
            Forgot password?
          </Link>
          <Link href="#privacy" variant="quiet">
            Privacy
          </Link>
        </div>
        <Divider />
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Draft</Badge>
          <Badge tone="brand">New</Badge>
          <Badge tone="success">Live</Badge>
          <Badge tone="warning">Low stock</Badge>
          <Badge tone="error">Failed</Badge>
          <Badge tone="info">Scheduled</Badge>
          <Divider orientation="vertical" className="h-6" />
          <Badge tone="brand">12</Badge>
          <Badge tone="success" dot>
            Active
          </Badge>
          <Badge tone="error" dot>
            Locked
          </Badge>
          <Badge dot>Invited</Badge>
        </div>
      </div>
    </PlaygroundSection>
  );
}

function Fields() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const invalid = email.length > 0 && !email.includes('@');
  return (
    <PlaygroundSection title="Fields">
      <div className="grid gap-6 md:grid-cols-2">
        <TextField
          label="Work email"
          type="email"
          autoComplete="email"
          description="The one your team signs in with."
          startIcon={<MailIcon size={20} />}
          placeholder="name@company.in"
          value={email}
          onChange={setEmail}
          {...(invalid ? { errorMessage: 'Enter an email address, like name@company.in' } : {})}
        />
        <TextField label="Store name" isRequired placeholder="Glow Studio" />
        <PasswordField
          label="Password"
          description="At least 12 characters."
          purpose="new"
          startIcon={<LockIcon size={20} />}
        />
        <CodeInput
          label="Code from your authenticator app"
          value={code}
          onChange={setCode}
          onComplete={(done) => {
            toasts.add({ title: `Code ${done} entered`, tone: 'info' });
          }}
        />
        <TextField label="Disabled" isDisabled defaultValue="Can't change this" />
        <TextField label="With an error" errorMessage="This name is taken." defaultValue="Glow" />
      </div>
    </PlaygroundSection>
  );
}

const SKIN_TYPES: PickerOption[] = [
  { value: 'dry', label: 'Dry' },
  { value: 'oily', label: 'Oily', description: 'Shiny by noon' },
  { value: 'combination', label: 'Combination' },
  { value: 'sensitive', label: 'Sensitive' },
  { value: 'unsure', label: 'Not sure yet', isDisabled: true },
];

const STATES: PickerOption[] = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Delhi',
  'Goa',
  'Gujarat',
  'Karnataka',
  'Kerala',
  'Maharashtra',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'West Bengal',
].map((name) => ({ value: name, label: name }));

const CATEGORIES: HierarchyOption[] = [
  {
    value: 'makeup',
    label: 'Makeup',
    children: [
      {
        value: 'lips',
        label: 'Lips',
        children: [
          { value: 'lipstick', label: 'Lipstick' },
          { value: 'lip-gloss', label: 'Lip gloss' },
          { value: 'lip-liner', label: 'Lip liner' },
        ],
      },
      {
        value: 'eyes',
        label: 'Eyes',
        children: [
          { value: 'kajal', label: 'Kajal' },
          { value: 'mascara', label: 'Mascara' },
        ],
      },
    ],
  },
  {
    value: 'skin-care',
    label: 'Skin care',
    children: [
      { value: 'serum', label: 'Serum' },
      { value: 'sunscreen', label: 'Sunscreen' },
    ],
  },
  { value: 'old-stock', label: 'Old stock', isDisabled: true },
];

function Choices() {
  const [terms, setTerms] = useState(false);
  // DS-6.2: an offer is never ticked for the user.
  const [offers, setOffers] = useState<string[]>([]);
  const [speed, setSpeed] = useState('standard');
  const [skin, setSkin] = useState<string | null>('oily');
  const [concerns, setConcerns] = useState<string[]>([]);
  const [state, setState] = useState<string | null>(null);
  const [starts, setStarts] = useState<string | null>(todayInIndia());
  const [validity, setValidity] = useState<DateRange | null>(null);
  const [shade, setShade] = useState<string | null>('#C2185B');
  const [category, setCategory] = useState<string | null>('lipstick');
  const [areas, setAreas] = useState<string[]>([]);
  const channels = ['email', 'push'];
  const allOffers = offers.length === channels.length;
  return (
    <PlaygroundSection title="Choices and pickers">
      <div className="grid gap-8 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Checkbox
            isSelected={allOffers}
            isIndeterminate={offers.length > 0 && !allOffers}
            onChange={(on) => {
              setOffers(on ? channels : []);
            }}
          >
            Send me offers
          </Checkbox>
          <div className="flex flex-col ps-8">
            {channels.map((channel) => (
              <Checkbox
                key={channel}
                isSelected={offers.includes(channel)}
                onChange={(on) => {
                  setOffers(on ? [...offers, channel] : offers.filter((one) => one !== channel));
                }}
              >
                {channel === 'email' ? 'By email' : 'As browser notifications'}
              </Checkbox>
            ))}
          </div>
          <Checkbox
            isSelected={terms}
            onChange={setTerms}
            description="You can read them any time from your account."
            {...(terms ? {} : { errorMessage: 'Accept the terms to go on' })}
          >
            I accept the{' '}
            <Link href="#terms" variant="inline">
              terms of use
            </Link>
          </Checkbox>
          <Checkbox isDisabled defaultSelected>
            Locked for your role
          </Checkbox>
        </div>
        <RadioGroup
          label="Payout schedule"
          defaultValue="weekly"
          description="When we send your earnings."
        >
          <Radio value="weekly">Every week</Radio>
          <Radio value="fortnightly">Every two weeks</Radio>
          <Radio value="monthly" description="On the 1st">
            Every month
          </Radio>
        </RadioGroup>
        <RadioGroup
          label="Delivery"
          look="cards"
          orientation="horizontal"
          value={speed}
          onChange={setSpeed}
          className="md:col-span-2"
        >
          <Radio value="standard" description="3 to 5 days, free over ₹999">
            Standard
          </Radio>
          <Radio value="express" description="Tomorrow, ₹99">
            Express
          </Radio>
          <Radio value="pickup" description="Not in your area yet" isDisabled>
            Store pickup
          </Radio>
        </RadioGroup>
        <Select
          label="Skin type"
          options={SKIN_TYPES}
          value={skin}
          onChange={setSkin}
          isClearable
        />
        <Select
          label="Concerns"
          selectionMode="multiple"
          options={SKIN_TYPES}
          value={concerns}
          onChange={setConcerns}
          placeholder="Choose any"
        />
        <ComboBox
          label="State"
          options={STATES}
          value={state}
          onChange={setState}
          placeholder="Search states"
          description="Where the order goes."
        />
        <Select label="Disabled" options={SKIN_TYPES} defaultValue="dry" isDisabled />
        <DatePicker
          label="Offer starts"
          value={starts}
          onChange={setStarts}
          minValue={todayInIndia()}
        />
        <DateRangePicker label="Offer runs" value={validity} onChange={setValidity} />
        <DatePicker label="Goes live" withTime description="India time." />
        <DateRangePicker
          label="Offer window"
          withTime
          description="From and to, India time."
          defaultValue={{ start: '2026-12-22T09:25:00.000Z', end: '2026-12-27T23:55:00.000Z' }}
        />
        <DatePicker label="With an error" defaultValue="2026-01-01" maxValue="2025-12-31" />
        <ColorPicker
          label="Shade colour"
          value={shade}
          onChange={setShade}
          swatches={['#8B1E3F', '#C2185B', '#D6336C', '#E8833A', '#5C3A21']}
        />
        <HierarchySelect
          label="Category"
          options={CATEGORIES}
          value={category}
          onChange={setCategory}
          description="Where shoppers find it."
        />
        <HierarchySelect
          label="Show in"
          selectionMode="multiple"
          selectable="any"
          options={CATEGORIES}
          value={areas}
          onChange={setAreas}
          placeholder="Every category"
        />
      </div>
    </PlaygroundSection>
  );
}

function Overlays() {
  return (
    <PlaygroundSection title="Dialogs, sheets, popovers, menus and tooltips">
      <div className="flex flex-wrap items-center gap-3">
        <DialogTrigger>
          <Button variant="outline">Edit details</Button>
          <Dialog
            title="Edit details"
            description="Changes show on the store at once."
            footer={(close) => (
              <>
                <Button variant="outline" onPress={close}>
                  Cancel
                </Button>
                <Button variant="gradient" onPress={close}>
                  Save
                </Button>
              </>
            )}
          >
            <TextField label="Display name" defaultValue="Glow Studio" />
          </Dialog>
        </DialogTrigger>

        <DialogTrigger>
          <Button variant="destructive">Delete banner</Button>
          <Dialog
            role="alertdialog"
            title="Delete this banner?"
            description="It comes off the Home page at once. This can't be undone."
            footer={(close) => (
              <>
                <Button variant="outline" onPress={close}>
                  Keep it
                </Button>
                <Button
                  variant="destructive"
                  onPress={() => {
                    close();
                    toasts.add({ title: 'Banner deleted', tone: 'success' });
                  }}
                >
                  Delete
                </Button>
              </>
            )}
          >
            {null}
          </Dialog>
        </DialogTrigger>

        {(['start', 'end', 'bottom'] as const).map((side) => (
          <DialogTrigger key={side}>
            <Button variant="outline">Sheet from the {side}</Button>
            <Sheet side={side} title={`From the ${side}`} description="Swipe-free: Escape closes.">
              <p>A sheet holds a menu, a filter or the details of a row.</p>
            </Sheet>
          </DialogTrigger>
        ))}

        <DialogTrigger>
          <Button variant="outline">Filters</Button>
          <Popover title="Filters">
            {(close) => (
              <div className="flex flex-col gap-3">
                <TextField label="Brand" />
                <Button size="sm" onPress={close}>
                  Apply
                </Button>
              </div>
            )}
          </Popover>
        </DialogTrigger>

        <MenuTrigger>
          <IconButton label="Account" icon={<UserIcon size={20} />} variant="outline" />
          <Menu
            onAction={(key) => {
              toasts.add({ title: `Chose ${String(key)}` });
            }}
          >
            <MenuSection title="Asha Verma">
              <MenuItem id="profile" icon={<UserIcon size={20} />}>
                Profile
              </MenuItem>
              <MenuItem id="settings" icon={<SettingsIcon size={20} />}>
                Settings
              </MenuItem>
            </MenuSection>
            <MenuSeparator />
            <MenuItem id="sign-out" tone="destructive" icon={<SignOutIcon size={20} />}>
              Sign out
            </MenuItem>
          </Menu>
        </MenuTrigger>

        <TooltipTrigger>
          <IconButton label="Notifications" icon={<NotificationsIcon size={20} />} />
          <Tooltip>3 new since you last looked</Tooltip>
        </TooltipTrigger>
      </div>
    </PlaygroundSection>
  );
}

function Feedback() {
  const [loading, setLoading] = useState(true);
  return (
    <PlaygroundSection title="Toasts, alerts and loading">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            onPress={() => {
              toasts.add({ title: 'Saved', description: 'Your banner is live.', tone: 'success' });
            }}
          >
            Success toast
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              toasts.add({
                title: "Couldn't save",
                description: 'Check your connection and try again.',
                tone: 'error',
              });
            }}
          >
            Error toast
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              toasts.add({
                title: 'Product archived',
                action: {
                  label: 'Undo',
                  onAction: () => {
                    toasts.add({ title: 'Restored', tone: 'success' });
                  },
                },
              });
            }}
          >
            Toast with undo
          </Button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Alert tone="info" title="Payouts move to Mondays">
            From 1 January, payouts reach your bank every Monday.
          </Alert>
          <Alert tone="success" title="Store approved" />
          <Alert
            tone="warning"
            title="2 products are almost out of stock"
            action={
              <Link href="#stock" variant="standalone">
                Review stock
              </Link>
            }
          />
          <Alert tone="error" title="Payment failed">
            The bank declined it. Try another method.
          </Alert>
        </div>
        <div className="flex flex-col gap-4">
          <ProgressBar label="Uploading photos" value={64} />
          <ProgressBar label="Preparing the report" isIndeterminate />
          <div className="flex items-center gap-3 text-foreground-muted">
            <Spinner label="Loading orders" />
            <span aria-hidden="true">Loading orders</span>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <Button
            variant="ghost"
            className="self-start"
            onPress={() => {
              setLoading((value) => !value);
            }}
          >
            {loading ? 'Show the content' : 'Show the skeleton'}
          </Button>
          <div
            aria-busy={loading}
            className="flex items-center gap-4 rounded-lg border border-border p-4"
          >
            {loading ? (
              <>
                <Skeleton shape="circle" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="w-1/3" />
                  <Skeleton className="w-2/3" />
                </div>
              </>
            ) : (
              <>
                <span className="inline-flex size-10 items-center justify-center rounded-full bg-brand-subtle text-brand-subtle-foreground">
                  AV
                </span>
                <div>
                  <p className="font-semibold">Asha Verma</p>
                  <p className="text-sm text-foreground-muted">Catalog team</p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </PlaygroundSection>
  );
}

function App() {
  const [family, setFamily] = useState<MotionFamily>('staff');
  return (
    <UiProvider motion={family}>
      <PlaygroundShell title="@beautinique/frontend-components" links={LINKS}>
        <div className="flex flex-col gap-4">
          <h1 className="font-display text-4xl font-semibold">Components</h1>
          <FamilyChoice family={family} onChange={setFamily} />
        </div>
        <Buttons />
        <Content />
        <Fields />
        <Choices />
        <Overlays />
        <Feedback />
      </PlaygroundShell>
      <ToastRegion queue={toasts} />
    </UiProvider>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

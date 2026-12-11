import {
  CopyIcon,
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
  CodeInput,
  Dialog,
  DialogTrigger,
  Divider,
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
  Sheet,
  Skeleton,
  Spinner,
  TextField,
  ToastRegion,
  Tooltip,
  TooltipTrigger,
  UiProvider,
  createToastQueue,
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
          <Button isPending={pending} onPress={press}>
            {pending ? 'Saving' : 'Save changes'}
          </Button>
          <Button variant="outline" isDisabled>
            Disabled
          </Button>
          <Button variant="secondary">
            <PlusIcon size={20} />
            Add product
          </Button>
          <IconButton label="Refresh" icon={<RefreshIcon size={20} />} />
          <IconButton label="Settings" icon={<SettingsIcon size={20} />} variant="outline" />
          <IconButton label="Add" icon={<PlusIcon size={20} />} variant="primary" size="lg" />
          <IconButton label="Copy" icon={<CopyIcon size={16} />} size="sm" isPending={pending} />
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
          value={email}
          onChange={setEmail}
          {...(invalid ? { errorMessage: 'Enter an email address, like name@company.in' } : {})}
        />
        <TextField label="Store name" isRequired placeholder="Glow Studio" />
        <PasswordField label="Password" description="At least 12 characters." purpose="new" />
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

function Overlays() {
  return (
    <PlaygroundSection title="Dialogs, sheets, popovers, menus and tooltips">
      <div className="flex flex-wrap items-center gap-3">
        <DialogTrigger>
          <Button variant="outline">Edit details</Button>
          <Dialog title="Edit details" description="Changes show on the store at once.">
            {(close) => (
              <div className="flex flex-col gap-4">
                <TextField label="Display name" defaultValue="Glow Studio" />
                <div className="flex flex-wrap justify-end gap-3">
                  <Button variant="ghost" onPress={close}>
                    Cancel
                  </Button>
                  <Button onPress={close}>Save</Button>
                </div>
              </div>
            )}
          </Dialog>
        </DialogTrigger>

        <DialogTrigger>
          <Button variant="destructive">Delete banner</Button>
          <Dialog
            role="alertdialog"
            title="Delete this banner?"
            description="It comes off the Home page at once. This can't be undone."
          >
            {(close) => (
              <div className="flex flex-wrap justify-end gap-3">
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
              </div>
            )}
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

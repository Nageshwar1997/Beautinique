import { NO_WORD_KINDS, toUiError, type ApiClient } from '@beautinique/frontend-api-client';
import { ReadProblem } from '@beautinique/frontend-app-shell';
import {
  Badge,
  Button,
  Dialog,
  Skeleton,
  useMotionPreset,
  type ToastQueue,
} from '@beautinique/frontend-components';
import { MonitorIcon, SignOutIcon, SmartphoneIcon } from '@beautinique/frontend-icons';
import { formatDate, formatTime } from '@beautinique/shared-clock';
import { identityRoutes, type App, type RouteOutput } from '@beautinique/shared-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, m } from 'motion/react';
import { useId, useRef, useState, type RefObject } from 'react';

// "My devices" (D-533, D-535): where the account is signed in now, in every app, and signing the
// others out. One card for every app: it takes the app's client and toasts, and nothing of the
// staff session, so the Customer, Seller and Delivery apps put the same card in their own pages.

/** The routes of the card, for the app's one client. */
export const MY_DEVICES_ROUTES = Object.freeze({
  deviceSessions: identityRoutes.sessions.list,
  endDeviceSession: identityRoutes.sessions.end,
  endOtherDeviceSessions: identityRoutes.sessions.endOthers,
});

export type MyDevicesClient = ApiClient<typeof MY_DEVICES_ROUTES>;

type DeviceSessions = RouteOutput<typeof identityRoutes.sessions.list>;
type DeviceSession = DeviceSessions['sessions'][number];

/** Each app's name on a row. */
const APP_LABELS: Readonly<Record<App, string>> = Object.freeze({
  customer: 'Beautinique',
  seller: 'Seller',
  admin: 'Admin',
  'super-admin': 'Super Admin',
  master: 'Master',
  'support-desk': 'Support Desk',
  finance: 'Finance',
  'logistics-ops': 'Logistics Ops',
  delivery: 'Delivery',
  'growth-studio': 'Growth Studio',
  creator: 'Creator',
});

const PHONE = /\b(?:Android|iOS)$/;

const at = (iso: string) => {
  const instant = new Date(iso);
  return `${formatDate(instant)}, ${formatTime(instant)}`;
};

/**
 * The server's list, read again: an answer that was lost does not say whether a session ended, the
 * list does. `undefined` when it cannot be read either.
 */
type ReadAgain = () => Promise<readonly DeviceSession[] | undefined>;

export interface MyDevicesProps {
  /** The app's client, with `MY_DEVICES_ROUTES` among its routes. */
  client: MyDevicesClient;
  /** The app's toasts. */
  toasts: ToastQueue;
  /** The account's email, on top of the list. */
  email: string;
}

function DeviceRow({
  session,
  index,
  client,
  toasts,
  readAgain,
  onEnded,
}: {
  session: DeviceSession;
  index: number;
  client: MyDevicesClient;
  toasts: ToastQueue;
  readAgain: ReadAgain;
  onEnded: (id: string) => void;
}) {
  const preset = useMotionPreset();
  const app = APP_LABELS[session.app];
  const Icon = PHONE.test(session.browser) ? SmartphoneIcon : MonitorIcon;
  const ended = () => {
    onEnded(session.id);
    toasts.add({
      title: `Signed out of ${app}`,
      description: `${session.browser} needs a new sign-in now.`,
      tone: 'success',
    });
  };
  const end = useMutation({
    mutationFn: () => client.endDeviceSession({ params: { sessionId: session.id } }),
    onSuccess: ended,
    onError: async (error) => {
      const failure = toUiError(error, client.endDeviceSession.route);
      if (failure.kind === 'not-found') {
        // Over already, and its record is gone: what the person wanted.
        onEnded(session.id);
        toasts.add({ title: 'That session had ended already', tone: 'info' });
        return;
      }
      const noWord = NO_WORD_KINDS.has(failure.kind);
      const live = noWord ? await readAgain() : undefined;
      if (live !== undefined && !live.some((one) => one.id === session.id)) {
        ended();
        return;
      }
      toasts.add({
        title:
          noWord && live === undefined
            ? `Not known whether ${app} was signed out`
            : `Still signed in to ${app}`,
        description: failure.message,
        tone: 'error',
      });
    },
  });
  return (
    <m.li
      layout="position"
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: { ...preset.enter, delay: index * preset.stagger } }}
      exit={{ opacity: 0, transition: preset.exit }}
      transition={{ layout: preset.layout }}
      className="grid grid-cols-[auto_1fr] items-center gap-3 rounded-lg border border-border p-4 sm:grid-cols-[auto_1fr_auto] sm:items-start sm:gap-y-1"
    >
      <span className="inline-flex size-10 items-center justify-center rounded-full bg-brand-subtle text-brand-subtle-foreground sm:row-span-2">
        <Icon size={20} />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {app}
          {session.current ? (
            <Badge tone="success" dot>
              This device
            </Badge>
          ) : null}
        </p>
        <p className="text-sm wrap-anywhere">{session.browser}</p>
      </div>
      <dl className="col-span-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm sm:col-span-1 sm:col-start-2">
        <dt className="text-foreground-muted">Signed in</dt>
        <dd>{at(session.signedInAt)}</dd>
        <dt className="text-foreground-muted">Last active</dt>
        <dd>{session.current ? 'Now' : at(session.lastActiveAt)}</dd>
        {session.current ? (
          <>
            <dt className="text-foreground-muted">Ends at the latest</dt>
            <dd>{at(session.endsAt)}</dd>
          </>
        ) : null}
      </dl>
      {session.current ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="col-span-2 justify-self-start sm:col-span-1 sm:col-start-3 sm:row-span-2 sm:row-start-1"
          aria-label={`Sign out of ${app} on ${session.browser}`}
          isPending={end.isPending}
          onPress={() => {
            end.mutate();
          }}
        >
          Sign out
        </Button>
      )}
    </m.li>
  );
}

function DevicesSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p role="status" className="sr-only">
        Loading your devices
      </p>
      {['a', 'b'].map((key) => (
        <Skeleton key={key} shape="block" className="h-28 w-full" />
      ))}
    </div>
  );
}

const otherSessions = (count: number) =>
  count === 1 ? '1 other session' : `${String(count)} other sessions`;

/** "Sign out of all other devices", with its confirm (DS-6.12). */
function EndOthers({
  count,
  focusAfter,
  client,
  toasts,
  readAgain,
  onEnded,
}: {
  /** 0 with none left: no button then, and its dialog can still close. */
  count: number;
  focusAfter: RefObject<HTMLElement | null>;
  client: MyDevicesClient;
  toasts: ToastQueue;
  readAgain: ReadAgain;
  onEnded: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const ended = (title: string) => {
    onEnded();
    toasts.add({ title, description: 'You are still signed in here.', tone: 'success' });
  };
  const end = useMutation({
    mutationFn: () => client.endOtherDeviceSessions(),
    onSuccess: (answer) => {
      ended(`${otherSessions(answer.ended)} ended`);
    },
    onError: async (error) => {
      const failure = toUiError(error, client.endOtherDeviceSessions.route);
      const noWord = NO_WORD_KINDS.has(failure.kind);
      const live = noWord ? await readAgain() : undefined;
      if (live?.every((one) => one.current)) {
        ended('Every other device is signed out');
        return;
      }
      toasts.add({
        title:
          noWord && live === undefined
            ? 'Not known whether they were signed out'
            : 'No other device was signed out',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: () => {
      setAsking(false);
    },
  });
  return (
    <>
      {count === 0 ? (
        <p className="text-sm text-foreground-muted">No other device is signed in.</p>
      ) : (
        <Button
          variant="outline"
          className="self-start"
          startIcon={<SignOutIcon size={20} />}
          onPress={() => {
            setAsking(true);
          }}
        >
          Sign out of all other devices
        </Button>
      )}
      <Dialog
        role="alertdialog"
        size="sm"
        title="Sign out of all other devices?"
        isOpen={asking}
        focusAfter={focusAfter}
        onOpenChange={(open) => {
          if (!open && !end.isPending) setAsking(false);
        }}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close} isDisabled={end.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              isPending={end.isPending}
              onPress={() => {
                end.mutate();
              }}
            >
              Sign out
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-2 text-sm text-foreground-muted">
          <p>
            {otherSessions(count)} {count === 1 ? 'ends' : 'end'} now, also other Beautinique apps
            open on this device. You stay signed in here.
          </p>
          <p>Each of them needs a new sign-in.</p>
        </div>
      </Dialog>
    </>
  );
}

/** The card "My devices": the account's live sessions, and signing the others out. */
export function MyDevices({ client, toasts, email }: MyDevicesProps) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const queryClient = useQueryClient();
  const devices = useQuery(client.deviceSessions.query());
  const key = client.deviceSessions.key();

  // The rows go at once; the server's list follows. The button that was pressed goes with its row,
  // so the focus moves to the card's title and not to the top of the page.
  const keepOnly = (stays: (session: DeviceSession) => boolean) => {
    heading.current?.focus();
    queryClient.setQueryData<DeviceSessions>(key, (old) =>
      old === undefined ? old : { sessions: old.sessions.filter(stays) },
    );
    void queryClient.invalidateQueries({ queryKey: client.deviceSessions.routeKey });
  };
  const readAgain: ReadAgain = async () => {
    const again = await devices.refetch();
    return again.isSuccess ? again.data.sessions : undefined;
  };
  const others = devices.data?.sessions.filter((session) => !session.current).length ?? 0;

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6 shadow-sm"
    >
      <div className="flex flex-col gap-1">
        <h2
          ref={heading}
          id={titleId}
          tabIndex={-1}
          className="self-start rounded-sm text-lg font-semibold focus-visible:focus-ring"
        >
          My devices
        </h2>
        <p className="text-sm text-foreground-muted">
          Where <span className="font-medium wrap-anywhere text-foreground">{email}</span> is signed
          in now, in every app. Sign out of any you do not know, then reset your password.
        </p>
      </div>
      <ReadProblem page={devices} route={client.deviceSessions.route} what="Your devices" />
      {devices.isPending ? (
        <DevicesSkeleton />
      ) : devices.data === undefined ? null : (
        <>
          <ul aria-labelledby={titleId} className="flex flex-col gap-3">
            <AnimatePresence>
              {devices.data.sessions.map((session, index) => (
                <DeviceRow
                  key={session.id}
                  session={session}
                  index={index}
                  client={client}
                  toasts={toasts}
                  readAgain={readAgain}
                  onEnded={(id) => {
                    keepOnly((one) => one.id !== id);
                  }}
                />
              ))}
            </AnimatePresence>
          </ul>
          <EndOthers
            count={others}
            focusAfter={heading}
            client={client}
            toasts={toasts}
            readAgain={readAgain}
            onEnded={() => {
              keepOnly((one) => one.current);
            }}
          />
        </>
      )}
    </section>
  );
}

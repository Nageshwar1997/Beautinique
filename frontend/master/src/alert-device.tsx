import { ApiError, toUiError } from '@beautinique/frontend-api-client';
import { ReadProblem } from '@beautinique/frontend-app-shell';
import { useFocusAfterChange } from '@beautinique/frontend-areas';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Alert, Badge, Button, Dialog, Skeleton } from '@beautinique/frontend-components';
import { NotificationsIcon } from '@beautinique/frontend-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { BOXES } from './boxes.ts';
import { at } from './format.ts';
import { useMasterClient, usePush } from './master.tsx';
import { OtherAlertDevices } from './other-alert-devices.tsx';

// "Alerts on this device" (D-508 rule 5): whether this device gets the owner's alerts by browser
// push, which boxes, and its last test. The browser asks for its permission only on "Turn on". Below
// it, the owner's other devices with alerts (D-535).

const BOX_NAMES = new Map(BOXES.map((box) => [box.id, box.label]));

function boxesText(boxes: readonly string[]): string {
  const names = boxes.map((box) => BOX_NAMES.get(box as 'ops') ?? box);
  return names.length === 0 ? 'No box' : `${names.join(' and ')} alerts`;
}

/** What the browser said, in words the person can act on. */
function pushFailure(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return 'The browser did not allow notifications for Master. Allow them in the site settings, then turn the alerts on again.';
  }
  if (error instanceof ApiError) return toUiError(error).message;
  return 'The browser could not turn on push here. Check the connection and try again.';
}

export function AlertDeviceCard() {
  const client = useMasterClient();
  const push = usePush();
  const { toasts } = useDashboardAuth();
  const queryClient = useQueryClient();
  const [confirmOff, setConfirmOff] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const device = useQuery(client.alertDevice.query());
  const focusAfterChange = useFocusAfterChange(device.data);
  const refresh = () => queryClient.invalidateQueries({ queryKey: client.alertDevice.routeKey });

  const turnOn = useMutation({
    mutationFn: async (publicKey: string) => {
      const answer = await push.requestPermission();
      if (answer !== 'granted') throw new DOMException('Not allowed', 'NotAllowedError');
      await client.alertDeviceOn({ body: await push.subscribe(publicKey) });
    },
    onMutate: () => {
      setProblem(null);
    },
    onSuccess: () => {
      focusAfterChange(() => title.current);
      toasts.add({
        title: 'Alerts are on',
        description: 'This device gets the alerts. Send a test push to see one.',
        tone: 'success',
      });
    },
    onError: (error) => {
      setProblem(pushFailure(error));
    },
    onSettled: refresh,
  });
  const turnOff = useMutation({
    mutationFn: async () => {
      // The server first: once it forgets the device, no alert goes to it, whatever the browser does.
      await client.alertDeviceOff();
      await push.unsubscribe().catch(() => undefined);
    },
    onSuccess: () => {
      focusAfterChange(() => title.current);
      setConfirmOff(false);
      toasts.add({ title: 'Alerts are off on this device', tone: 'success' });
    },
    onError: (error) => {
      setConfirmOff(false);
      setProblem(pushFailure(error));
    },
    onSettled: refresh,
  });
  const test = useMutation({
    ...client.alertDeviceTest.mutation(),
    onMutate: () => {
      setProblem(null);
    },
    onSuccess: (answer) => {
      queryClient.setQueryData(client.alertDevice.key(), answer);
      toasts.add(
        answer.device?.lastTestOk === true
          ? {
              title: 'Test push sent',
              description: 'It shows on this device in a moment.',
              tone: 'success',
            }
          : {
              title: 'The test push did not go',
              description: 'Turn the alerts off and on again on this device.',
              tone: 'error',
            },
      );
    },
    onError: (error) => {
      setProblem(toUiError(error, client.alertDeviceTest.route).message);
    },
  });

  const support = push.support();
  const blocked = support === 'supported' && push.permission() === 'denied';
  const busy = turnOn.isPending || turnOff.isPending || test.isPending;

  return (
    <section
      aria-labelledby="alert-device"
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex size-10 items-center justify-center rounded-full bg-brand-subtle text-brand-subtle-foreground">
          <NotificationsIcon size={20} />
        </span>
        <h2
          ref={title}
          id="alert-device"
          tabIndex={-1}
          className="rounded-sm text-lg font-semibold focus-visible:focus-ring"
        >
          Alerts on this device
        </h2>
        {device.data === undefined ? null : device.data.device === null ? (
          <Badge tone="neutral" dot>
            Off
          </Badge>
        ) : (
          <Badge tone="success" dot>
            On
          </Badge>
        )}
      </div>
      <ReadProblem page={device} route={client.alertDevice.route} what="This device's alerts" />
      {device.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : device.data === undefined ? null : device.data.device === null ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-foreground-muted">
            This device does not get the alerts. Turn them on to get a notification for every
            severity 1 and 2 alert, even with Master closed.
          </p>
          {support === 'home-screen' ? (
            <Alert tone="info" title="Add Master to the Home Screen first">
              On an iPhone or iPad, alerts come only to the app on the Home Screen: tap Share, then
              Add to Home Screen, open Master from there and turn the alerts on.
            </Alert>
          ) : support === 'unsupported' ? (
            <Alert tone="warning" title="This browser cannot get push alerts">
              Open Master in a current Chrome, Edge, Firefox or Safari to turn the alerts on.
            </Alert>
          ) : blocked ? (
            <Alert tone="warning" title="Notifications are blocked">
              This browser blocks notifications for Master. Allow them in the site settings, then
              turn the alerts on.
            </Alert>
          ) : (
            <Button
              variant="primary"
              className="self-start"
              isPending={turnOn.isPending}
              onPress={() => {
                turnOn.mutate(device.data.publicKey);
              }}
            >
              Turn on
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-foreground-muted">Gets</dt>
            <dd className="font-medium">{boxesText(device.data.device.boxes)}</dd>
            <dt className="text-foreground-muted">On since</dt>
            <dd className="font-medium">{at(device.data.device.createdAt)}</dd>
            <dt className="text-foreground-muted">Last test push</dt>
            <dd className="font-medium">
              {device.data.device.lastTestAt === null
                ? 'None yet'
                : `${at(device.data.device.lastTestAt)}, ${device.data.device.lastTestOk === true ? 'sent' : 'did not go'}`}
            </dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              isPending={test.isPending}
              isDisabled={busy && !test.isPending}
              onPress={() => {
                test.mutate({});
              }}
            >
              Send test push
            </Button>
            <Button
              variant="ghost"
              isDisabled={busy}
              onPress={() => {
                setConfirmOff(true);
              }}
            >
              Turn off
            </Button>
          </div>
        </div>
      )}
      {problem === null ? null : (
        <Alert tone="error" live>
          {problem}
        </Alert>
      )}
      <OtherAlertDevices />
      <Dialog
        role="alertdialog"
        size="sm"
        title="Turn off alerts on this device?"
        description="This device stops getting the alerts by push. The Inbox keeps every alert."
        isOpen={confirmOff}
        focusAfter={title}
        onOpenChange={setConfirmOff}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close} isDisabled={turnOff.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              isPending={turnOff.isPending}
              onPress={() => {
                turnOff.mutate();
              }}
            >
              Turn off
            </Button>
          </>
        )}
      >
        {null}
      </Dialog>
    </section>
  );
}

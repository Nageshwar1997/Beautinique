import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { ReadProblem } from '@beautinique/frontend-app-shell';
import { isStepUpCancelled, useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Button, Dialog, Skeleton, useMotionPreset } from '@beautinique/frontend-components';
import {
  notifyPermissions,
  type notifyRoutes,
  type RouteOutput,
} from '@beautinique/shared-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, m } from 'motion/react';
import { useRef, useState } from 'react';

import { at } from './format.ts';
import { useMasterClient } from './master.tsx';

// "Other devices with alerts" (SR-101, D-535 rule 4), in the card "Alerts on this device": a phone
// that is lost cannot turn its own alerts off, so the owner does it from here, with a fresh code.

type OtherDevices = RouteOutput<typeof notifyRoutes.alertDevice.others>;
type OtherDevice = OtherDevices['devices'][number];

const lastTest = ({ lastTestAt, lastTestOk }: OtherDevice) =>
  lastTestAt === null
    ? 'No test push yet'
    : `Last test push ${at(lastTestAt)}, ${lastTestOk === true ? 'sent' : 'did not go'}`;

export function OtherAlertDevices() {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const preset = useMotionPreset();
  const { toasts } = useDashboardAuth();
  const queryClient = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const mayRemove = useCan(notifyPermissions.alertDeviceRemove.name);
  const others = useQuery(client.otherAlertDevices.query());
  // The device stays while the dialog closes, so its words do not go before it does.
  const [asked, setAsked] = useState<OtherDevice | null>(null);
  const [asking, setAsking] = useState(false);

  /** The row goes at once; the server's list follows. */
  const gone = (id: string) => {
    queryClient.setQueryData<OtherDevices>(client.otherAlertDevices.key(), (old) =>
      old === undefined ? old : { devices: old.devices.filter((device) => device.id !== id) },
    );
    void queryClient.invalidateQueries({ queryKey: client.otherAlertDevices.routeKey });
  };
  const turnedOff = (device: OtherDevice) => {
    gone(device.id);
    toasts.add({ title: `Alerts are off on ${device.browser}`, tone: 'success' });
  };
  const readAgain = async () => {
    const again = await others.refetch();
    return again.isSuccess ? again.data.devices : undefined;
  };
  const remove = useMutation({
    mutationFn: (device: OtherDevice) =>
      stepUp.run(
        () => client.removeAlertDevice({ params: { id: device.id } }),
        `Turn off the alerts on ${device.browser}`,
      ),
    onSuccess: (_answer, device) => {
      turnedOff(device);
    },
    onError: async (error, device) => {
      // No code given: nothing was sent, and the dialog just closes.
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.removeAlertDevice.route);
      if (failure.kind === 'not-found') {
        gone(device.id);
        toasts.add({ title: 'That device had its alerts off already', tone: 'info' });
        return;
      }
      const went = await outcomeOf(
        failure,
        readAgain,
        (devices) => !devices.some(({ id }) => id === device.id),
      );
      if (went === 'done') {
        turnedOff(device);
        return;
      }
      toasts.add({
        title:
          went === 'unknown'
            ? `Not known whether alerts are off on ${device.browser}`
            : `Alerts are still on for ${device.browser}`,
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: () => {
      setAsking(false);
    },
  });

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <h3
        ref={heading}
        id="other-alert-devices"
        tabIndex={-1}
        className="self-start rounded-sm font-semibold focus-visible:focus-ring"
      >
        Other devices with alerts
      </h3>
      <ReadProblem page={others} route={client.otherAlertDevices.route} what="Your other devices" />
      {others.isPending ? (
        <Skeleton className="h-14 w-full" />
      ) : others.data === undefined ? null : others.data.devices.length === 0 ? (
        <p className="text-sm text-foreground-muted">No other device gets the alerts.</p>
      ) : (
        <ul aria-labelledby="other-alert-devices" className="flex flex-col gap-2">
          <AnimatePresence>
            {others.data.devices.map((device, index) => (
              <m.li
                key={device.id}
                layout="position"
                initial={{ opacity: 0, y: preset.rise }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { ...preset.enter, delay: index * preset.stagger },
                }}
                exit={{ opacity: 0, transition: preset.exit }}
                transition={{ layout: preset.layout }}
                className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-muted px-3 py-2"
              >
                <div className="flex min-w-48 flex-1 flex-col text-sm">
                  <span className="font-medium wrap-anywhere">{device.browser}</span>
                  <span className="text-foreground-muted">On since {at(device.createdAt)}</span>
                  <span className="text-foreground-muted">{lastTest(device)}</span>
                </div>
                {mayRemove ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Turn off the alerts on ${device.browser}, on since ${at(device.createdAt)}`}
                    onPress={() => {
                      setAsked(device);
                      setAsking(true);
                    }}
                  >
                    Turn off
                  </Button>
                ) : null}
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <Dialog
        role="alertdialog"
        size="sm"
        title={`Turn off the alerts on ${asked?.browser ?? 'that device'}?`}
        isOpen={asking}
        focusAfter={heading}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setAsking(false);
        }}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close} isDisabled={remove.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              isPending={remove.isPending}
              onPress={() => {
                if (asked !== null) remove.mutate(asked);
              }}
            >
              Turn off
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-2 text-sm text-foreground-muted">
          <p>It stops getting the alerts by push now. The Inbox keeps every alert.</p>
          <p>
            They come back there only when someone signs in to Master on it and turns them on again.
          </p>
        </div>
      </Dialog>
    </div>
  );
}

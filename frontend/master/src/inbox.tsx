import { Choices } from '@beautinique/frontend-app-shell';
import { useCan, usePermissions } from '@beautinique/frontend-authz';
import { BoxList, useUnread } from '@beautinique/frontend-inbox';
import { notifyPermissions, type AlertBox } from '@beautinique/shared-contracts';
import { useSearchParams } from 'react-router';

import { AlertDeviceCard } from './alert-device.tsx';
import { BOXES, boxRoutes, inboxHref } from './boxes.ts';
import { useMasterClient } from './master.tsx';

// The Inbox (D-508 rule 4): the owner's Ops and Security boxes as tabs, each "All" or "Open", both
// in the address (DS-5.6). A row opens its detail in a side sheet and is read from then on.

/** The Inbox page: the boxes the person reads, and this device's alerts above them. */
export function Inbox() {
  const permissions = usePermissions();
  const client = useMasterClient();
  const [search] = useSearchParams();
  const boxes = BOXES.filter((box) => permissions.can(box.permission));
  const box = boxes.find((each) => each.id === search.get('box')) ?? boxes[0];
  const open = search.get('state') === 'open';
  const ops = useUnread(client.opsUnread, {
    enabled: boxes.some((each) => each.id === 'ops'),
  });
  const security = useUnread(client.securityUnread, {
    enabled: boxes.some((each) => each.id === 'security'),
  });
  const unread: Record<AlertBox, number | undefined> = {
    ops: ops.data?.unread,
    security: security.data?.unread,
  };
  const devices = useCan(notifyPermissions.alertDeviceManage.name);
  return (
    <div className="mx-auto flex w-full max-w-224 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Inbox
        </h1>
        <p className="text-foreground-muted">
          The alerts of the system, the newest first. A row you open is read.
        </p>
      </header>
      {devices ? <AlertDeviceCard /> : null}
      {box === undefined ? null : (
        <section aria-labelledby="inbox-box" className="flex flex-col gap-4">
          <h2 id="inbox-box" className="sr-only">
            {box.label} box
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Choices
              label="Boxes"
              items={boxes.map((each) => {
                const count = unread[each.id];
                return {
                  id: each.id,
                  label: each.label,
                  href: inboxHref(each.id, open),
                  active: each.id === box.id,
                  ...(count === undefined ? {} : { count }),
                };
              })}
            />
            <Choices
              label="Filter"
              items={[
                { id: 'all', label: 'All', href: inboxHref(box.id, false), active: !open },
                { id: 'open', label: 'Open', href: inboxHref(box.id, true), active: open },
              ]}
            />
          </div>
          <BoxList
            key={`${box.id}-${String(open)}`}
            routes={boxRoutes(client, box.id)}
            name={`the ${box.label} box`}
            rows="alerts"
            open={open}
            empty={open ? 'No open alerts. Everything here is put right.' : 'Nothing here yet.'}
          />
        </section>
      )}
    </div>
  );
}

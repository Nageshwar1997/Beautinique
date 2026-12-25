import { Card } from '@beautinique/frontend-app-shell';
import { useStaffAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Button, Sheet } from '@beautinique/frontend-components';
import {
  HUB_STAFF_ROLES,
  logisticsPermissions,
  type Hub,
  type PlaceRef,
  type RouteOutput,
  type SubDistrictArea,
} from '@beautinique/shared-contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { LiveBadge, Readiness, SwitchBadge, gapLines } from './parts.tsx';
import { useAreaRefresh, useAreasClient } from './provider.tsx';
import { SiteForm, SiteRecord } from './site.tsx';
import {
  ClosingNote,
  SWITCH_WORDS,
  SwitchDialog,
  switchAct,
  switchedWords,
  type SwitchChange,
} from './switch-dialog.tsx';

// The hub of a sub-district (D-534 rule 2): its switch, whether it is live, what it lacks, its
// record and its staff. Its Admin's app sets it up and edits it (its client has `hubSave`); a
// Super Admin's reads it (D-537 rule 3).

const DESCRIPTION = {
  on: 'It goes live when its district and its state are on too: then its pincodes can order.',
  off: 'No new order comes from the pincodes it serves until it is on again.',
} as const;

export interface HubCardProps {
  area: SubDistrictArea;
  hub: Hub | null;
  district: PlaceRef;
  state: PlaceRef;
  /** The page's list of the pincodes that need a look. */
  lookHref: string;
}

export function HubCard({ area, hub, district, state, lookHref }: HubCardProps) {
  const client = useAreasClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const refresh = useAreaRefresh();
  const queryClient = useQueryClient();
  const canSwitch = useCan(logisticsPermissions.subDistrictSwitch.name);
  const canManage = useCan(logisticsPermissions.hubManage.name);
  const [switching, setSwitching] = useState(false);
  const [editing, setEditing] = useState(false);
  const [isSending, setSending] = useState(false);
  const { hubSave } = client;
  const lacks = gapLines(area);
  const act = switchAct(area.switch);
  const retired = area.gaps.includes('retired');
  const ready = area.live
    ? 'Orders come in from the pincodes it serves.'
    : area.switch.on
      ? 'It goes live when its district and its state are on too.'
      : 'Everything is in place: it can be turned on.';
  const params = { subDistrictCode: String(area.code) };
  // The answer is the page's at once: a dialog closes on it, and does not wait for the reads.
  const put = (part: { subDistrict: SubDistrictArea } | { hub: Hub }) => {
    queryClient.setQueryData<RouteOutput<typeof client.area.route>>(
      client.area.key({ params }),
      (page) => (page === undefined ? undefined : { ...page, ...part }),
    );
  };
  const turn = async (change: SwitchChange, label: string) => {
    const after = await stepUp.run(() => client.areaSwitch({ params, body: change }), label);
    put({ subDistrict: after });
    void refresh();
    toasts.add({ ...switchedWords('Sub-district', area.switch, after), tone: 'success' });
  };
  return (
    <Card
      title="Hub"
      index={0}
      headingLevel={2}
      aside={
        <span className="flex gap-1.5">
          <SwitchBadge its={area.switch} />
          <LiveBadge live={area.live} />
        </span>
      }
    >
      {act === 'keep' ? (
        <ClosingNote closing={area.switch.closing} open={area.open} canKeep={canSwitch} />
      ) : (
        <Readiness
          lacks={lacks}
          isOn={area.switch.on}
          ready={ready}
          hrefs={{ pincodesToLook: lookHref }}
        />
      )}
      {hub === null ? null : <SiteRecord site={hub} roles={HUB_STAFF_ROLES} />}
      {hubSave === undefined ? (
        <p className="text-sm text-foreground-muted">
          Its Admin sets the hub up and keeps its record, in the Admin app.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canSwitch ? (
          <Button
            // The page's next step is the filled button: the hub first, then its switch.
            variant={act === 'on' && area.gaps.length === 0 ? 'primary' : 'outline'}
            onPress={() => {
              setSwitching(true);
            }}
          >
            {SWITCH_WORDS[act]}
          </Button>
        ) : null}
        {hubSave !== undefined && canManage && !retired ? (
          <Button
            variant={hub === null ? 'primary' : 'outline'}
            onPress={() => {
              setEditing(true);
            }}
          >
            {hub === null ? 'Set up the hub' : 'Edit'}
          </Button>
        ) : null}
      </div>
      <SwitchDialog
        name={area.name}
        its={area.switch}
        open={area.open}
        lacks={lacks}
        description={DESCRIPTION}
        route={client.areaSwitch.route}
        onChange={turn}
        isOpen={switching}
        onOpenChange={setSwitching}
      />
      {hubSave === undefined ? null : (
        <Sheet
          title={hub === null ? 'Set up the hub' : 'Edit the hub'}
          description="Where it is, and who works in it. Each person signs in with their own email."
          isOpen={editing}
          onOpenChange={(open) => {
            if (!isSending) setEditing(open);
          }}
        >
          <SiteForm
            what="hub"
            of={{ state, district, subDistrict: { code: area.code, name: area.name } }}
            site={hub}
            roles={HUB_STAFF_ROLES}
            route={hubSave.route}
            save={async (body) => {
              const saved = await hubSave({ params, body });
              put({ hub: saved });
              return saved;
            }}
            onDone={() => {
              setEditing(false);
            }}
            onSending={setSending}
          />
        </Sheet>
      )}
    </Card>
  );
}

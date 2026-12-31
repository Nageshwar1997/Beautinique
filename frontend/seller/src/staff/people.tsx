import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { dayWords, useFocusAfterChange } from '@beautinique/frontend-areas';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Badge, Button } from '@beautinique/frontend-components';
import { EmptyNote, ListLoading } from '@beautinique/frontend-staff';
import { formatDate, istDay } from '@beautinique/shared-clock';
import { needsAuthenticator, STORE_ROLE_NAMES } from '@beautinique/shared-contracts';
import { useState, type RefObject } from 'react';

import { useSellerClient } from '../seller.tsx';
import { MemberDialog, RemoveDialog, type Asked } from './dialogs.tsx';
import { hasEnded, placesTaken, useStoreStaff, type StoreMember } from './store-staff.ts';

// The people of the store (D-554 rules 2, 8 and 9): their role, its last day, and those whose role is
// over and who can still have one again.

/** How they sign in (D-554 rule 7): the Account Owner sees who has no authenticator. */
const signInWords = ({ role, authenticator }: StoreMember): string => {
  if (authenticator) return 'Signs in with an authenticator app.';
  return needsAuthenticator(role)
    ? 'No authenticator app yet: they set one up before they can work.'
    : 'Signs in with a password, and a code by email in a new browser.';
};

function MemberCard({
  member,
  index,
  onAsk,
}: {
  member: StoreMember;
  index: number;
  onAsk: (asked: Asked) => void;
}) {
  const { name, email, role, since, lastDay, endsSoon, keptUntil } = member;
  return (
    <Card
      title={name}
      index={Math.min(index, 12)}
      aside={
        keptUntil === null ? (
          <Badge tone="neutral">{STORE_ROLE_NAMES[role]}</Badge>
        ) : (
          <Badge tone="error" dot>
            Role ended
          </Badge>
        )
      }
    >
      <p className="text-sm wrap-anywhere text-foreground-muted">{email}</p>
      {keptUntil === null ? (
        <>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <span>Since {formatDate(new Date(since))}</span>
            <span>Last day {dayWords(lastDay)}</span>
            {endsSoon ? (
              <Badge tone="warning" dot>
                Ends soon
              </Badge>
            ) : null}
          </p>
          <p className="text-sm text-foreground-muted">{signInWords(member)}</p>
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Change the role or last day of ${name}`}
              onPress={() => {
                onAsk({ what: 'change', member });
              }}
            >
              Change the role or last day
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Take away the role of ${name}`}
              onPress={() => {
                onAsk({ what: 'remove', member });
              }}
            >
              Take away
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-foreground-muted">
            They were {STORE_ROLE_NAMES[role]} until {dayWords(lastDay)}, and cannot sign in now.
            You can give them a role again until {dayWords(keptUntil)}; then their account is
            deleted with its data.
          </p>
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Give a role again to ${name}`}
              onPress={() => {
                onAsk({ what: 'give', member });
              }}
            >
              Give a role again
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

/** The People tab: those who work in the store, then those who did not long ago. */
export function PeopleTab({ part }: { part: RefObject<HTMLElement | null> }) {
  const client = useSellerClient();
  const { clock } = useDashboardAuth();
  const staff = useStoreStaff();
  const focusAfterChange = useFocusAfterChange(staff.data);
  const [asked, setAsked] = useState<Asked | null>(null);
  const close = () => {
    setAsked(null);
  };
  const people = staff.data?.people ?? [];
  const members = [
    ...people.filter((member) => !hasEnded(member)),
    ...people.filter((member) => hasEnded(member)),
  ];
  return (
    <div className="flex flex-col gap-4">
      <ReadProblem page={staff} route={client.storeStaff.route} what="Your staff" />
      {staff.isPending ? <ListLoading>Loading your staff</ListLoading> : null}
      {staff.data === undefined ? null : (
        <p className="text-sm text-foreground-muted">
          {placesTaken(staff.data)} of {staff.data.limits.people} people, with the invites that
          wait. You are not counted.
        </p>
      )}
      {staff.data === undefined ? null : members.length === 0 ? (
        <EmptyNote>Nobody yet. Invite someone from the Invites tab.</EmptyNote>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {members.map((member, index) => (
            <MemberCard key={member.accountId} member={member} index={index} onAsk={setAsked} />
          ))}
        </div>
      )}
      <MemberDialog asked={asked} today={istDay(clock.now())} focusAfter={part} onClose={close} />
      <RemoveDialog
        asked={asked}
        focusAfter={part}
        readAgain={async () => {
          const again = await staff.refetch();
          return again.isSuccess ? again.data : undefined;
        }}
        onSent={() => {
          focusAfterChange(() => part.current);
        }}
        onClose={close}
      />
    </div>
  );
}

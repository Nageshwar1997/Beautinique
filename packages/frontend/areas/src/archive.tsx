import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Button } from '@beautinique/frontend-components';
import { useMutation } from '@tanstack/react-query';
import { useState, type RefObject } from 'react';

import { ConfirmDialog } from './confirm-dialog.tsx';
import { useFocusAfterChange } from './focus.ts';
import type { FailedRoute } from './parts.tsx';
import { useAreaRefresh } from './provider.tsx';

/** A saved hub or warehouse, as far as archiving it goes. */
export interface ArchivableSite {
  id: string;
  name: string;
}

export interface ArchiveSiteProps {
  what: 'hub' | 'warehouse';
  /** The one to archive; null for no button: there is none, its place is on, or it is not theirs. */
  site: ArchivableSite | null;
  /** The place it is of: "Haveli". */
  place: string;
  route: FailedRoute;
  /** Archives the one with this id, and no other that the place may have by now. */
  archive: (id: string) => Promise<unknown>;
  /**
   * Reads the place again, for the page too: the id of what it has now, null for none, `undefined`
   * when not read.
   */
  readAgain: () => Promise<string | null | undefined>;
  /** Takes it off the page. */
  onArchived: () => void;
  /** Where the focus goes: the button goes with what it archived (DS-8.4). */
  focusAfter: RefObject<HTMLElement | null>;
}

/**
 * Archives a hub or a main warehouse (D-548): closed for good, with its record kept, once its place
 * is off and the person has said yes. The place can have a new one after it.
 */
export function ArchiveSite({
  what,
  site,
  place,
  route,
  archive,
  readAgain,
  onArchived,
  focusAfter,
}: ArchiveSiteProps) {
  const { toasts } = useDashboardAuth();
  const refresh = useAreaRefresh();
  // What was asked about stays till the dialog has left: the page has it no more by then.
  const [asked, setAsked] = useState<ArchivableSite | null>(null);
  const [isOpen, setOpen] = useState(false);
  const focusOnceGone = useFocusAfterChange(site === null);
  const archived = () => {
    toasts.add({
      title: what === 'hub' ? 'Hub archived' : 'Warehouse archived',
      description: `${place} can have a new one now.`,
      tone: 'success',
    });
  };
  const send = useMutation({
    mutationFn: ({ id }: ArchivableSite) => archive(id),
    onSuccess: () => {
      onArchived();
      archived();
    },
    onError: async (error, { id }) => {
      const failure = toUiError(error, route);
      // The place has it no more: what it has now says whether somebody else was first.
      const gone = failure.kind === 'not-found';
      const went = await outcomeOf(
        gone ? { kind: 'unknown' } : failure,
        readAgain,
        (now) => now !== id,
      );
      if (went === 'done') {
        if (gone) toasts.add({ title: 'It was archived already', tone: 'info' });
        else archived();
        return;
      }
      // Refused because its place is on: the button goes once the page is read, after the dialog did.
      focusOnceGone(() => focusAfter.current);
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it was archived' : 'Not archived',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: () => {
      setOpen(false);
      // Refused too: its place may have been turned on, or another person archived it.
      void refresh();
    },
  });
  return (
    <>
      {site === null ? null : (
        <Button
          variant="outline"
          onPress={() => {
            setAsked(site);
            setOpen(true);
          }}
        >
          Archive
        </Button>
      )}
      <ConfirmDialog
        title={`Archive ${asked?.name ?? `the ${what}`}?`}
        isOpen={isOpen}
        focusAfter={focusAfter}
        isPending={send.isPending}
        confirm="Archive"
        destructive
        onConfirm={() => {
          if (asked !== null) send.mutate(asked);
        }}
        onClose={() => {
          setOpen(false);
        }}
      >
        <p>It closes for good: it cannot be opened again.</p>
        <p>
          Its record is not deleted, since an old order may name it. {place} can have a new {what}{' '}
          after it.
        </p>
      </ConfirmDialog>
    </>
  );
}

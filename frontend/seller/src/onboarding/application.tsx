import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Badge, type BadgeTone } from '@beautinique/frontend-components';
import { SECTION_TITLES, reasonWords } from '@beautinique/frontend-sellers';
import { formatDate } from '@beautinique/shared-clock';
import {
  SELLER_SECTIONS,
  type SellerApplication,
  type SellerSection,
  type SellerSectionState,
} from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useSellerClient } from '../seller.tsx';

// The application to sell, as every page of it reads and keeps it (D-552 rule 3): one answer of the
// server, which each save, upload and removal gives back whole.

/** The page of each part, its words, and where it is. */
export const SECTION: Readonly<
  Record<SellerSection, { title: string; about: string; path: string }>
> = Object.freeze({
  business: {
    title: SECTION_TITLES.business,
    about: 'Its name, address and numbers, and its PAN card.',
    path: '/application/business',
  },
  brand: {
    title: SECTION_TITLES.brand,
    about: 'The brand you sell, and the proof that you may.',
    path: '/application/brand',
  },
  gst: {
    title: SECTION_TITLES.gst,
    about: 'A GSTIN and its certificate for each state you sell from.',
    path: '/application/gst',
  },
  contacts: {
    title: SECTION_TITLES.contacts,
    about: 'Who customers reach. It is shown with every product.',
    path: '/application/contacts',
  },
  agreement: {
    title: SECTION_TITLES.agreement,
    about: 'The seller agreement, and what you promise with it.',
    path: '/application/agreement',
  },
});
/** Where the whole of it is read once more, and sent. */
export const REVIEW_PATH = '/application/review';

const STATE: Readonly<Record<SellerSectionState, { label: string; tone: BadgeTone }>> =
  Object.freeze({
    toDo: { label: 'To do', tone: 'neutral' },
    done: { label: 'Done', tone: 'success' },
    fix: { label: 'Fix this', tone: 'error' },
  });

export function StateBadge({ state }: { state: SellerSectionState }) {
  const { label, tone } = STATE[state];
  return (
    <Badge tone={tone} dot className="shrink-0">
      {label}
    </Badge>
  );
}

/** A day in India, in words: "30 Dec 2026". */
export const dayOf = (time: string) => formatDate(new Date(time));

/** Its appeal is with Seller Ops, so it stays as it was answered (D-553 rule 6). */
export const isAppealed = ({ status, rejection }: SellerApplication) =>
  status === 'rejected' && rejection?.appeal.state === 'sent';

/** It may be changed: before it is sent, and once it came back. */
export const isOpen = (application: SellerApplication) =>
  application.status === 'draft' || (application.status === 'rejected' && !isAppealed(application));

/** The parts that are not done, in the order of the checklist. */
export const openSections = ({ sections }: SellerApplication): SellerSection[] =>
  SELLER_SECTIONS.filter((section) => sections[section] !== 'done');

export interface Problem {
  reason: string;
  note: string | null;
}

/** What Seller Ops said of a part, while it is still to put right. */
export function problemOf(
  { sections, rejection }: SellerApplication,
  section: SellerSection,
): Problem | undefined {
  if (sections[section] !== 'fix') return undefined;
  const found = rejection?.problems.find((one) => one.section === section);
  if (found === undefined) return undefined;
  return { reason: reasonWords(found.reason), note: found.note };
}

/** The application of whoever is signed in, with the notice that comes before it. */
export const useApplication = () => useQuery(useSellerClient().application.query());

/** Puts an answer of the server on every page, and says a change in a toast. */
export function useKeep() {
  const client = useSellerClient();
  const queryClient = useQueryClient();
  const { toasts } = useDashboardAuth();
  const { queryKey } = client.application.query();
  return {
    keep: (next: SellerApplication) => {
      // A read that is on its way is older than this, and would put the old one back.
      void queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Awaited<ReturnType<typeof client.application>>>(queryKey, (page) =>
        // Two answers may cross: the one that counts more changes is the newer.
        page === undefined || (page.application?.version ?? 0) > next.version
          ? page
          : { ...page, application: next },
      );
    },
    readAgain: () => queryClient.invalidateQueries({ queryKey }),
    say: (title: string, description: string) => {
      toasts.add({ tone: 'success', title, description });
    },
  };
}

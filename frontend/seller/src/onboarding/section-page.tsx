import { ReadProblem } from '@beautinique/frontend-app-shell';
import { Alert, Link, Skeleton } from '@beautinique/frontend-components';
import { BackIcon } from '@beautinique/frontend-icons';
import type { SellerApplication, SellerSection } from '@beautinique/shared-contracts';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';

import { useSellerClient } from '../seller.tsx';
import {
  SECTION,
  StateBadge,
  dayOf,
  isAppealed,
  isOpen,
  problemOf,
  useApplication,
  type Problem,
} from './application.tsx';
import { HoldProvider } from './hold.tsx';

// What the pages of an application share (D-552 rule 3): the way back, the heading, what Seller Ops
// said, and nothing to fill in while the application is with them.

/** What is not right with a part, in the words of Seller Ops: never who said it (D-552 rule 11). */
export function ProblemAlert({ problem, at }: { problem: Problem; at: string | undefined }) {
  return (
    <Alert tone="error" title={problem.reason}>
      {problem.note === null ? null : (
        <p className="wrap-anywhere whitespace-pre-line">{problem.note}</p>
      )}
      {at === undefined ? null : <p>From Seller Ops, {dayOf(at)}.</p>}
    </Alert>
  );
}

export interface ApplicationPageProps {
  title: string;
  about: string;
  aside?: (application: SellerApplication) => ReactNode;
  children: (application: SellerApplication) => ReactNode;
}

/** A page of the application: Home has the notice and the start that come before it. */
export function ApplicationPage({ title, about, aside, children }: ApplicationPageProps) {
  const client = useSellerClient();
  const page = useApplication();
  const application = page.data?.application ?? null;
  if (page.isSuccess && (application === null || (!page.data.notice.agreed && isOpen(application))))
    return <Navigate to="/" replace />;
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-6 px-gutter py-8">
      <Link href="/" variant="standalone" className="inline-flex items-center gap-2 self-start">
        <BackIcon size={20} />
        Home
      </Link>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1
            tabIndex={-1}
            className="min-w-0 font-display text-3xl font-semibold wrap-anywhere focus:outline-none"
          >
            {title}
          </h1>
          {application === null ? null : aside?.(application)}
        </div>
        <p className="text-foreground-muted">{about}</p>
      </header>
      <ReadProblem page={page} route={client.application.route} what="Your application" />
      {page.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <p role="status" className="sr-only">
            Loading your application
          </p>
          <Skeleton shape="block" className="h-72 w-full" />
          <Skeleton shape="block" className="h-40 w-full" />
        </div>
      ) : application === null ? null : (
        <HoldProvider>{children(application)}</HoldProvider>
      )}
    </div>
  );
}

export interface SectionPageProps {
  section: SellerSection;
  /** The part to change: only while the application may be changed. */
  children: (application: SellerApplication) => ReactNode;
  /** The part to read, once it is sent or approved. */
  details: (application: SellerApplication) => ReactNode;
}

export function SectionPage({ section, children, details }: SectionPageProps) {
  const { title, about } = SECTION[section];
  return (
    <ApplicationPage
      title={title}
      about={about}
      aside={(application) => <StateBadge state={application.sections[section]} />}
    >
      {(application) => {
        if (!isOpen(application)) {
          return (
            <>
              <Alert tone="info">
                {application.status === 'approved'
                  ? 'Your application is approved, so nothing here changes on its own.'
                  : isAppealed(application)
                    ? 'Your appeal is with Seller Ops. To change this, take the appeal back on the Home page.'
                    : 'This is with Seller Ops. To change it, take your application back on the Home page.'}
              </Alert>
              {details(application)}
            </>
          );
        }
        const problem = problemOf(application, section);
        return (
          <>
            {problem === undefined ? null : (
              <ProblemAlert problem={problem} at={application.rejection?.at} />
            )}
            {children(application)}
          </>
        );
      }}
    </ApplicationPage>
  );
}

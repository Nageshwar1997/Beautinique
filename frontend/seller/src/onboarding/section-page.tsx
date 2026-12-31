import { ReadProblem } from '@beautinique/frontend-app-shell';
import { Alert, Skeleton } from '@beautinique/frontend-components';
import type { SellerApplication, SellerSection } from '@beautinique/shared-contracts';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';

import { SubPage } from '../page.tsx';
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
    <SubPage title={title} about={about} aside={application === null ? null : aside?.(application)}>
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
    </SubPage>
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

import { toUiError } from '@beautinique/frontend-api-client';
import { Card, NotFoundState, ReadProblem } from '@beautinique/frontend-app-shell';
import { momentWords } from '@beautinique/frontend-areas';
import {
  Alert,
  Badge,
  IconButton,
  Link,
  Skeleton,
  buttonStyles,
  type BadgeTone,
} from '@beautinique/frontend-components';
import { BackIcon, ChevronRightIcon, RefreshIcon } from '@beautinique/frontend-icons';
import {
  SELLER_SECTIONS,
  type SellerApplicationStatus,
  type SellerQueue,
  type SellerReview,
} from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';

import { SELLERS_PATH, applicationHref, viewHref } from './address.ts';
import { useAnswer } from './answer.ts';
import { AppealAnswer, AppealCard } from './appeal.tsx';
import type { OpenDocument } from './documents.tsx';
import { Failure, Marks, Problems, StopNote } from './parts.tsx';
import { useReadSellersAgain, useSellers } from './provider.tsx';
import { ReviewForm } from './review-form.tsx';
import { ReviewSection } from './sections.tsx';
import { MARK_WORDS, SECTION_TITLES, dayOf, waitWords } from './words.ts';

// One application to sell (D-553 rules 3 to 6): what was sent, what to look at first, and the answer
// of who may give it. For Master it is only to read.

const OBJECT_ID = /^[a-f0-9]{24}$/;

const STATUS: Readonly<Record<SellerApplicationStatus, { label: string; tone: BadgeTone }>> =
  Object.freeze({
    draft: { label: 'With the seller', tone: 'neutral' },
    submitted: { label: 'To check', tone: 'info' },
    rejected: { label: 'Sent back', tone: 'error' },
    approved: { label: 'Approved', tone: 'success' },
  });

function Header({ review, isFetching }: { review: SellerReview; isFetching: boolean }) {
  const readAgain = useReadSellersAgain();
  const { business, status, waitsFor, sentAt, days, late, marks, appeal } = review;
  const state =
    waitsFor === 'appeal' ? { label: 'Appeal', tone: 'warning' as const } : STATUS[status];
  const since = waitsFor === 'appeal' ? appeal?.sentAt : sentAt;
  return (
    <header className="flex flex-col gap-3">
      <Link
        href={waitsFor === 'appeal' ? viewHref('appeals') : SELLERS_PATH}
        variant="standalone"
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm"
      >
        <BackIcon size={16} />
        Sellers
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <h1
            tabIndex={-1}
            className="font-display text-3xl font-semibold wrap-anywhere focus:outline-none"
          >
            {business?.name ?? 'A deleted application'}
          </h1>
          <p className="text-foreground-muted">
            {since == null ? null : `Sent on ${momentWords(since)}. `}
            {days === null ? null : `It waits for ${waitWords(days)}.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge tone={state.tone} dot>
              {state.label}
            </Badge>
            <Marks late={late} marks={marks} />
          </div>
        </div>
        <IconButton
          variant="ghost"
          label="Refresh"
          icon={<RefreshIcon size={20} />}
          isPending={isFetching}
          onPress={() => void readAgain()}
        />
      </div>
    </header>
  );
}

/** The marks in whole sentences, above what they are about. */
function LookFirst({ marks }: Pick<SellerReview, 'marks'>) {
  if (marks.length === 0) return null;
  return (
    <Alert tone="warning" title="Look at this first">
      <ul className="list-disc ps-5">
        {marks.map((mark) => (
          <li key={mark}>{MARK_WORDS[mark].about}</li>
        ))}
      </ul>
    </Alert>
  );
}

function DecisionCard({ decision }: Pick<SellerReview, 'decision'>) {
  if (decision === null) return null;
  const isApproved = decision.result === 'approved';
  return (
    <Card title={isApproved ? 'It is approved' : 'It was sent back'} index={0} headingLevel={2}>
      <p className="text-foreground-muted">
        Seller Ops answered on {momentWords(decision.at)}
        {isApproved || decision.problems.length === 0 ? '.' : ', with this for the seller:'}
      </p>
      {isApproved || decision.problems.length === 0 ? null : (
        <Problems problems={decision.problems} />
      )}
    </Card>
  );
}

/** After an answer: on to the one that waits the longest (D-553 rule 5). */
function NextApplication({ list, answered }: { list: SellerQueue; answered: string }) {
  const { client } = useSellers();
  const page = useQuery(client.sellerQueue.query({ query: { queue: list } }));
  // The list may still have the one that was answered a moment ago.
  const next = page.data?.items.find(({ applicationId }) => applicationId !== answered);
  const isAppeal = list === 'appeals';
  return (
    <Card title="Your answer is given" index={0} headingLevel={2}>
      {page.isPending ? (
        <Skeleton className="h-11 w-48" />
      ) : next === undefined ? (
        <>
          <p className="text-foreground-muted">
            {page.isError
              ? 'The next one did not load.'
              : isAppeal
                ? 'No other appeal waits.'
                : 'No other application waits.'}
          </p>
          <Link href={viewHref(list)} variant="standalone" className="self-start">
            Back to the list
          </Link>
        </>
      ) : (
        <>
          <p className="wrap-anywhere text-foreground-muted">
            Next is {next.business}, which waits since {dayOf(next.at)}.
          </p>
          <Link
            href={applicationHref(next.applicationId)}
            className={buttonStyles({
              variant: 'primary',
              className: 'w-full no-underline sm:w-auto sm:self-start',
            })}
          >
            {isAppeal ? 'Next appeal' : 'Next application'}
            <ChevronRightIcon size={20} />
          </Link>
        </>
      )}
    </Card>
  );
}

/** One that is with its seller again, or that is deleted. */
function GoneCard() {
  return (
    <Card title="This application is not here now" index={0} headingLevel={2}>
      <p className="text-foreground-muted">
        Its seller took it back to change something, or it was deleted. It comes back to the list
        when it is sent again.
      </p>
      <Link href={SELLERS_PATH} variant="standalone" className="self-start">
        Back to the list
      </Link>
    </Card>
  );
}

function Application({ applicationId }: { applicationId: string }) {
  const { client, opens, decides, appeals } = useSellers();
  const answering = useAnswer();
  const page = useQuery(client.sellerReview.query({ params: { applicationId } }));
  const [answered, setAnswered] = useState<SellerQueue>();
  const after = useRef<HTMLDivElement>(null);
  // The buttons went with the answer, and their dialog with them: on to what comes next (DS-8.4).
  useEffect(() => {
    if (answered !== undefined) after.current?.focus();
  }, [answered]);

  if (page.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-6">
        <p role="status" className="sr-only">
          Loading the application
        </p>
        <Skeleton shape="block" className="h-20 w-72 max-w-full" />
        <Skeleton shape="block" className="h-64 w-full" />
        <Skeleton shape="block" className="h-64 w-full" />
      </div>
    );
  }
  if (page.isError && toUiError(page.error).kind === 'not-found') {
    return (
      <>
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Application
        </h1>
        <Failure failure={answering.failure} />
        <GoneCard />
      </>
    );
  }
  const problem = (
    <ReadProblem page={page} route={client.sellerReview.route} what="The application" />
  );
  if (page.isLoadingError) return problem;

  const review = page.data;
  const { waitsFor, stop } = review;
  const mayAnswer = stop === null && answered === undefined;
  const toDecide = mayAnswer && waitsFor === 'answer' ? decides : null;
  const toAppeal = mayAnswer && waitsFor === 'appeal' ? appeals : null;
  const isAnswering = toDecide !== null || toAppeal !== null;
  // Said to an Executive alone, also of one they sent back: the other note speaks to a Lead.
  const isForLead = waitsFor === 'appeal' && decides !== null && appeals === null;
  const open: OpenDocument | undefined =
    opens === null
      ? undefined
      : ({ id }) => opens.sellerDocumentOpen({ params: { applicationId, documentId: id } });
  const parts = open === undefined ? {} : { open };
  return (
    <>
      <Header review={review} isFetching={page.isFetching} />
      {problem}
      {isAnswering ? null : <Failure failure={answering.failure} />}
      <div ref={after} tabIndex={-1} className="rounded-xl focus-visible:focus-ring empty:hidden">
        {answered === undefined ? null : (
          <NextApplication list={answered} answered={applicationId} />
        )}
      </div>
      {stop !== null && answered === undefined && decides !== null && !isForLead ? (
        <StopNote stop={stop} />
      ) : null}
      {isForLead ? (
        <Alert tone="info" title="The Seller Ops Lead answers this">
          An appeal is for the Lead, so that not the same person looks at it twice.
        </Alert>
      ) : null}
      {opens === null && review.documents.length > 0 ? (
        <Alert tone="info" title="Only to read">
          Seller Ops answers the application and opens its documents. Here you see their names.
        </Alert>
      ) : null}
      {isAnswering ? <LookFirst marks={review.marks} /> : null}
      <DecisionCard decision={review.decision} />
      <AppealCard review={review} index={1} />
      {toDecide === null ? (
        SELLER_SECTIONS.map((section, index) => (
          <Card key={section} title={SECTION_TITLES[section]} index={index + 1} headingLevel={2}>
            <ReviewSection section={section} review={review} {...parts} />
          </Card>
        ))
      ) : (
        <ReviewForm
          // One that was sent again is another one to look at.
          key={review.version}
          review={review}
          decides={toDecide}
          answering={answering}
          after={after}
          onAnswered={() => {
            setAnswered('toCheck');
          }}
          {...parts}
        />
      )}
      {toAppeal === null ? null : (
        <AppealAnswer
          review={review}
          appeals={toAppeal}
          answering={answering}
          index={SELLER_SECTIONS.length + 1}
          after={after}
          onAnswered={() => {
            setAnswered('appeals');
          }}
        />
      )}
    </>
  );
}

/** The page of one application, for the route `/sellers/:applicationId`. */
export function ApplicationPage() {
  const { applicationId = '' } = useParams();
  if (!OBJECT_ID.test(applicationId)) return <NotFoundState />;
  return (
    <div className="mx-auto flex w-full max-w-224 flex-col gap-6 px-gutter py-6 md:py-8">
      <Application key={applicationId} applicationId={applicationId} />
    </div>
  );
}

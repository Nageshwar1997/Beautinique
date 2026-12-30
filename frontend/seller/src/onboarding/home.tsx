import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { NO_WORD_KINDS, toUiError, type UiError } from '@beautinique/frontend-api-client';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Link,
  ProgressBar,
  Skeleton,
  buttonStyles,
} from '@beautinique/frontend-components';
import {
  AgreementIcon,
  BrandIcon,
  BusinessIcon,
  ChevronRightIcon,
  PhoneIcon,
  TaxIcon,
} from '@beautinique/frontend-icons';
import {
  SELLER_NOTICE_VERSION,
  SELLER_SECTIONS,
  type SellerApplication,
  type SellerSection,
} from '@beautinique/shared-contracts';
import { useState, type ReactNode } from 'react';

import { useSellerClient } from '../seller.tsx';
import {
  REVIEW_PATH,
  SECTION,
  StateBadge,
  dayOf,
  isOpen,
  openSections,
  problemOf,
  useApplication,
  useKeep,
} from './application.tsx';
import { BusinessNotice } from './notice.tsx';

// The application to sell, on Home (D-552 rules 3, 7 and 11): the notice before anything is taken,
// the checklist of its parts, and what became of it once it is sent.

const ICONS: Readonly<Record<SellerSection, ReactNode>> = Object.freeze({
  business: <BusinessIcon size={20} />,
  brand: <BrandIcon size={20} />,
  gst: <TaxIcon size={20} />,
  contacts: <PhoneIcon size={20} />,
  agreement: <AgreementIcon size={20} />,
});

/** A call of a button, with its failure for the card. */
function useAct() {
  const { readAgain } = useKeep();
  const [isPending, setPending] = useState(false);
  const [failure, setFailure] = useState<UiError>();
  return {
    isPending,
    failure,
    run: async (act: () => Promise<void>) => {
      setPending(true);
      setFailure(undefined);
      try {
        await act();
      } catch (error) {
        const failed = toUiError(error);
        setFailure(failed);
        if (failed.kind === 'conflict' || NO_WORD_KINDS.has(failed.kind)) void readAgain();
      } finally {
        setPending(false);
      }
    },
  };
}

function Failure({ failure }: { failure: UiError | undefined }) {
  if (failure === undefined) return null;
  return (
    <Alert tone="error" live title={failure.message}>
      {failure.requestId === undefined ? null : <p>Ref {failure.requestId}</p>}
    </Alert>
  );
}

/** The notice about the business's details, with one empty tick (D-552 rule 7). */
function NoticeCard({ version, isStarted }: { version: string; isStarted: boolean }) {
  const client = useSellerClient();
  const { readAgain } = useKeep();
  const [isAgreed, setAgreed] = useState(false);
  const [isAsked, setAsked] = useState(false);
  const { isPending, failure, run } = useAct();
  // Nobody agrees to a text that this app does not have: the one it shows is of its own version.
  const isOld = version !== SELLER_NOTICE_VERSION;
  return (
    <Card title="Before you start" index={0} headingLevel={2}>
      <p className="text-foreground-muted">
        To sell here, we first check your business and its papers. This is what we take, and why.
      </p>
      <Alert tone="warning" title="Beautinique is a demo">
        Add only fake details and fake documents, never those of a real business or person.
      </Alert>
      <BusinessNotice />
      {isOld ? (
        <Alert
          tone="info"
          title="This notice has changed"
          action={
            <Button
              variant="outline"
              size="sm"
              onPress={() => {
                window.location.reload();
              }}
            >
              Load the app again
            </Button>
          }
        >
          Load the app again to read the new one.
        </Alert>
      ) : (
        <>
          <Failure failure={failure} />
          <Checkbox
            isSelected={isAgreed}
            onChange={(is) => {
              setAgreed(is);
              setAsked(false);
            }}
            errorMessage={isAsked && !isAgreed ? 'Tick this to go on.' : undefined}
          >
            I have read this notice and agree to it
          </Checkbox>
          <Button
            variant="gradient"
            className="w-full sm:w-auto sm:self-end"
            isPending={isPending}
            endIcon={<ChevronRightIcon size={20} />}
            onPress={() => {
              if (!isAgreed) {
                setAsked(true);
                return;
              }
              void run(async () => {
                await client.sellerNoticeAgree({
                  body: { version: SELLER_NOTICE_VERSION, agreed: true },
                });
                // One that fails here has its own button: the notice is agreed to.
                if (!isStarted) await client.applicationStart().finally(readAgain);
                else await readAgain();
              });
            }}
          >
            {isStarted ? 'Agree and go on' : 'Agree and start'}
          </Button>
        </>
      )}
    </Card>
  );
}

/** The notice is agreed to, and the start did not come through. */
function StartCard() {
  const client = useSellerClient();
  const { readAgain } = useKeep();
  const { isPending, failure, run } = useAct();
  return (
    <Card title="Your application to sell" index={0} headingLevel={2}>
      <Failure failure={failure} />
      <p className="text-foreground-muted">
        Five short parts, in any order. Each is kept as you save it.
      </p>
      <Button
        variant="gradient"
        className="w-full sm:w-auto sm:self-start"
        isPending={isPending}
        onPress={() =>
          void run(async () => {
            await client.applicationStart();
            await readAgain();
          })
        }
      >
        Start
      </Button>
    </Card>
  );
}

function SectionRow({
  section,
  application,
}: {
  section: SellerSection;
  application: SellerApplication;
}) {
  const { title, about, path } = SECTION[section];
  const problem = problemOf(application, section);
  return (
    <li>
      <Link
        href={path}
        variant="quiet"
        className="group flex w-full items-center gap-4 rounded-lg p-3 no-underline transition-colors duration-base hover:bg-surface-muted"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-subtle text-brand-subtle-foreground">
          {ICONS[section]}
        </span>
        <span className="flex min-w-0 grow flex-col gap-1">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">{title}</span>
            <StateBadge state={application.sections[section]} />
          </span>
          <span className="text-sm text-foreground-muted">
            {problem === undefined ? about : problem.reason}
          </span>
          {problem?.note == null ? null : (
            <span className="text-sm wrap-anywhere whitespace-pre-line text-foreground">
              {problem.note}
            </span>
          )}
        </span>
        <ChevronRightIcon
          size={20}
          className="shrink-0 text-foreground-muted transition-transform duration-base group-hover:translate-x-1"
        />
      </Link>
    </li>
  );
}

const Rows = ({
  sections,
  application,
}: {
  sections: readonly SellerSection[];
  application: SellerApplication;
}) => (
  <ul className="-mx-3 flex flex-col gap-1">
    {sections.map((section) => (
      <SectionRow key={section} section={section} application={application} />
    ))}
  </ul>
);

const ReviewLink = ({ children }: { children: ReactNode }) => (
  <Link
    href={REVIEW_PATH}
    className={buttonStyles({
      variant: 'primary',
      className: 'w-full no-underline sm:w-auto sm:self-end',
    })}
  >
    {children}
  </Link>
);

/** Before it is sent: the five parts, and when an untouched one goes. */
function DraftCard({ application }: { application: SellerApplication }) {
  const missing = openSections(application).length;
  const done = SELLER_SECTIONS.length - missing;
  return (
    <Card title="Your application to sell" index={0} headingLevel={2}>
      <ProgressBar
        label={`${String(done)} of ${String(SELLER_SECTIONS.length)} parts done`}
        value={done}
        maxValue={SELLER_SECTIONS.length}
        showValue={false}
      />
      <Rows sections={SELLER_SECTIONS} application={application} />
      {missing === 0 ? (
        <ReviewLink>Review and send</ReviewLink>
      ) : (
        <p className="text-sm text-foreground-muted">
          Do them in any order. Once all five are done, you review the application and send it.
        </p>
      )}
      {application.deletedOn === null ? null : (
        <p className="text-sm text-foreground-muted">
          If you do not change anything, it is deleted with its documents on{' '}
          {dayOf(application.deletedOn)}.
        </p>
      )}
    </Card>
  );
}

/** Sent back: only what is wrong, with why and when (D-552 rule 11). */
function RejectedCard({ application }: { application: SellerApplication }) {
  const missing = openSections(application);
  return (
    <Card
      title="Your application needs a change"
      index={0}
      headingLevel={2}
      aside={
        <Badge tone="error" dot>
          Sent back
        </Badge>
      }
    >
      <p className="text-foreground-muted">
        {application.rejection === null
          ? 'Seller Ops looked at it.'
          : `Seller Ops looked at it on ${dayOf(application.rejection.at)}.`}{' '}
        {missing.length === 0
          ? 'Everything is put right now: read it once more, and send it again.'
          : 'Put this right, then send it again. The rest is fine.'}
      </p>
      {missing.length === 0 ? (
        <ReviewLink>Review and send again</ReviewLink>
      ) : (
        <>
          <Rows sections={missing} application={application} />
          <Link href={REVIEW_PATH} className="self-start text-sm">
            See the whole application
          </Link>
        </>
      )}
      {application.documentsDeletedOn === null ? null : (
        <p className="text-sm text-foreground-muted">
          Its documents are deleted on {dayOf(application.documentsDeletedOn)}, unless you send it
          again before that.
        </p>
      )}
    </Card>
  );
}

function SentCard({ application }: { application: SellerApplication }) {
  const client = useSellerClient();
  const { keep, say } = useKeep();
  const { isPending, failure, run } = useAct();
  return (
    <Card
      title="Your application is with Seller Ops"
      index={0}
      headingLevel={2}
      aside={
        <Badge tone="info" dot>
          Sent
        </Badge>
      }
    >
      <Failure failure={failure} />
      <p className="text-foreground-muted">
        {application.sentAt === null ? '' : `You sent it on ${dayOf(application.sentAt)}. `}
        Nothing in it changes while they look at it, and their answer comes here. To change
        something, take it back: it is a draft again, with all that is in it.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          variant="outline"
          isPending={isPending}
          onPress={() =>
            void run(async () => {
              keep(await client.applicationTakeBack());
              say('Taken back', 'It is a draft again. Send it when you are ready.');
            })
          }
        >
          Take it back
        </Button>
        <Link href={REVIEW_PATH} className="self-start sm:self-center">
          See what you sent
        </Link>
      </div>
    </Card>
  );
}

function ApprovedCard({ application }: { application: SellerApplication }) {
  const name = application.brand.value?.name;
  return (
    <Card
      title="You are approved"
      index={0}
      headingLevel={2}
      aside={
        <Badge tone="success" dot>
          Approved
        </Badge>
      }
    >
      <p className="text-foreground-muted">
        Seller Ops approved your business{name === undefined ? '' : ` and your brand, ${name}`}.
        Adding products comes to this app next.
      </p>
      <Link href={REVIEW_PATH} className="self-start">
        See your application
      </Link>
    </Card>
  );
}

function StatusCard({ application }: { application: SellerApplication }) {
  switch (application.status) {
    case 'draft':
      return <DraftCard application={application} />;
    case 'submitted':
      return <SentCard application={application} />;
    case 'rejected':
      return <RejectedCard application={application} />;
    case 'approved':
      return <ApprovedCard application={application} />;
  }
}

/** The application of whoever is signed in, as far as it is. */
export function ApplicationOnHome() {
  const client = useSellerClient();
  const page = useApplication();
  if (page.isPending) {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          Loading your application
        </p>
        <Skeleton shape="block" className="h-96 w-full" />
      </div>
    );
  }
  const problem = (
    <ReadProblem page={page} route={client.application.route} what="Your application" />
  );
  if (page.isLoadingError) return problem;
  const { notice, application } = page.data;
  return (
    <>
      {problem}
      {!notice.agreed && (application === null || isOpen(application)) ? (
        <NoticeCard version={notice.version} isStarted={application !== null} />
      ) : application === null ? (
        <StartCard />
      ) : (
        <StatusCard key={application.status} application={application} />
      )}
    </>
  );
}

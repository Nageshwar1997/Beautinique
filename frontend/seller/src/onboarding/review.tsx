import { Card } from '@beautinique/frontend-app-shell';
import { NO_WORD_KINDS, toUiError, type UiError } from '@beautinique/frontend-api-client';
import { Alert, Button, Link } from '@beautinique/frontend-components';
import { SELLER_SECTIONS, type SellerApplication } from '@beautinique/shared-contracts';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { useSellerClient } from '../seller.tsx';
import { SECTION, StateBadge, isOpen, openSections, useKeep } from './application.tsx';
import { SectionDetails } from './details.tsx';
import { ApplicationPage } from './section-page.tsx';

// The whole application once more, then "Send" (D-552 rule 3): what is sent is what was read here,
// so an application that changed since is not sent.

function Send({ application }: { application: SellerApplication }) {
  const client = useSellerClient();
  const navigate = useNavigate();
  const { keep, readAgain, say } = useKeep();
  const [isPending, setPending] = useState(false);
  const [failure, setFailure] = useState<UiError>();
  const missing = openSections(application);
  const send = async () => {
    setPending(true);
    setFailure(undefined);
    try {
      keep(await client.applicationSend({ body: { version: application.version } }));
      say('Sent to Seller Ops', 'You see their answer on this page.');
      await navigate('/');
    } catch (error) {
      const failed = toUiError(error, client.applicationSend.route);
      setFailure(failed);
      // What is there now says what is missing, or that it is sent.
      if (failed.kind === 'conflict' || NO_WORD_KINDS.has(failed.kind)) await readAgain();
      setPending(false);
    }
  };
  return (
    <Card title="Send it to Seller Ops" index={SELLER_SECTIONS.length} headingLevel={2}>
      {failure === undefined ? null : (
        <Alert tone="error" live title={failure.message}>
          {failure.requestId === undefined ? null : <p>Ref {failure.requestId}</p>}
        </Alert>
      )}
      {missing.length === 0 ? (
        <p className="text-foreground-muted">
          They check it and answer here. Nothing in it changes while they look at it, and you can
          take it back until they answer.
        </p>
      ) : (
        <p>
          Still to do:{' '}
          {missing.map((section, at) => (
            <span key={section}>
              {at === 0 ? '' : ', '}
              <Link href={SECTION[section].path}>{SECTION[section].title}</Link>
            </span>
          ))}
          .
        </p>
      )}
      <Button
        variant="gradient"
        className="w-full sm:w-auto sm:self-end"
        isDisabled={missing.length > 0}
        isPending={isPending}
        onPress={() => void send()}
      >
        Send my application
      </Button>
    </Card>
  );
}

export function ReviewPage() {
  return (
    <ApplicationPage title="Your application" about="All of it, on one page.">
      {(application) => (
        <>
          {SELLER_SECTIONS.map((section, index) => (
            <Card
              key={section}
              title={SECTION[section].title}
              index={index}
              headingLevel={2}
              aside={
                isOpen(application) ? (
                  <span className="flex items-center gap-3">
                    <StateBadge state={application.sections[section]} />
                    <Link
                      href={SECTION[section].path}
                      aria-label={`Change ${SECTION[section].title}`}
                    >
                      Change
                    </Link>
                  </span>
                ) : null
              }
            >
              <SectionDetails section={section} application={application} />
            </Card>
          ))}
          {isOpen(application) ? <Send application={application} /> : null}
        </>
      )}
    </ApplicationPage>
  );
}

import { Link } from '@beautinique/frontend-components';
import { useId, type ReactNode } from 'react';

import { SECURITY_REPORT_URL, SECURITY_TXT_PATH } from './hosting.ts';

// The one Help page of every dashboard app (D-505, DS-8.10): its link sits in the account menu, next to
// Credits. Three things are the same in every app (who helps with signing in, how a security
// problem is reported, the app's one address), and each app adds a line for each of its parts.

export interface HelpTopicProps {
  /** The part of the app, as the nav names it. */
  title: string;
  /** One line: what it is for. */
  children: ReactNode;
}

/** One part of the app on the Help page. */
export function HelpTopic({ title, children }: HelpTopicProps) {
  return (
    <li className="flex flex-col gap-1">
      <h3 className="text-lg font-semibold text-foreground">{title}</h3>
      <p className="text-foreground-muted">{children}</p>
    </li>
  );
}

export interface HelpPageProps {
  /** The app's name: "Master". */
  appName: string;
  /** The app's one address, without `https://` (DS-5.10). */
  host: string;
  /** The app's own words on a lost password or authenticator, and who to ask. */
  signInHelp: ReactNode;
  /** The app's parts, as `HelpTopic`s; the section is left out without them. */
  children?: ReactNode;
  /** Where a security problem goes. @default SECURITY_REPORT_URL */
  reportHref?: string;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The Help page of a dashboard app. */
export function HelpPage({
  appName,
  host,
  signInHelp,
  children,
  reportHref = SECURITY_REPORT_URL,
}: HelpPageProps) {
  return (
    <article className="mx-auto flex w-full max-w-reading flex-col gap-8 px-gutter py-8">
      <header className="flex flex-col gap-2">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Help
        </h1>
        <p className="text-foreground-muted">What {appName} is for, and who to ask.</p>
      </header>
      {children === undefined ? null : (
        <Section title={`In ${appName}`}>
          <ul className="flex flex-col gap-4">{children}</ul>
        </Section>
      )}
      <Section title="Signing in">
        <div className="flex flex-col gap-2 text-foreground-muted">{signInHelp}</div>
      </Section>
      <Section title={`The address of ${appName}`}>
        <p className="text-foreground-muted">
          {appName} is only ever at{' '}
          <span className="font-mono wrap-anywhere text-foreground">https://{host}</span>. Never
          sign in on a page at any other address, even one that looks the same.
        </p>
      </Section>
      <Section title="Report a security problem">
        <p className="text-foreground-muted">
          Found something that could put people or their data at risk? Report it privately, never in
          a public issue or post.
        </p>
        {/* Both open a page of their own: the file is no route of the app, so the router would show
            "Not found" in its place. */}
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href={reportHref} target="_blank">
            Report a vulnerability
          </Link>
          <Link href={SECURITY_TXT_PATH} target="_blank">
            security.txt
          </Link>
        </p>
      </Section>
    </article>
  );
}

import { Card, MAIN_ID } from '@beautinique/frontend-app-shell';
import { AUTH_PATHS } from '@beautinique/frontend-auth-ui';
import { Alert, Badge, Link } from '@beautinique/frontend-components';
import { formatDate } from '@beautinique/shared-clock';
import { DATA_NOTICE_VERSIONS, STORE_STAFF_KEPT_DAYS } from '@beautinique/shared-contracts';
import { useId, type ReactNode } from 'react';

import { APP } from './app.ts';
import { BusinessNotice } from './onboarding/notice.tsx';

// The sellers' Data notice (D-255, D-551 rule 4, docs/COMPLIANCE.md §14.2, CL-089): apart from every
// other text, what is kept and why, item by item, before the person agrees. A change of its text is a
// new version in `DATA_NOTICE_VERSIONS`, with this date, in the same change: a consent names the
// version it was given to.

/** The day of the version. */
export const NOTICE_DATE = new Date('2026-12-31T06:30:00.000Z');

/** The days a closed account's data stays locked away for the law (D-250). */
const HOLD_DAYS = 180;
/** The days an invite waits after its code has ended (D-545). */
const INVITE_KEEP_DAYS = 30;

function Item({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <dt className="font-medium text-foreground">{title}</dt>
      <dd className="text-foreground-muted">{children}</dd>
    </div>
  );
}

const Items = ({ children }: { children: ReactNode }) => (
  <dl className="flex flex-col gap-3">{children}</dl>
);
const Text = ({ children }: { children: ReactNode }) => (
  <p className="text-foreground-muted">{children}</p>
);

interface Section {
  title: string;
  body: ReactNode;
}

/** The parts of the notice, in the order of docs/COMPLIANCE.md §14.2. */
export const SECTIONS: readonly Section[] = [
  {
    title: 'Who we are',
    body: (
      <Text>
        Beautinique Pvt Ltd (a dummy company) decides why and how your data is used: in the words of
        the law it is the Data Fiduciary. Once you sell here, you are one too, for the data of your
        own orders.
      </Text>
    ),
  },
  {
    title: 'What we keep, and why',
    body: (
      <Items>
        <Item title="Your account">
          Your name and email, to make your account and to write to you about it. If someone invites
          you to work in their store, they give us both first.
        </Item>
        <Item title="Your sign-in">
          Your password and your recovery codes, only in a form that nobody can read back, and the
          key of your authenticator app if you have one, encrypted: to let you in, and nobody else.
          Without an authenticator app, also which browsers you signed in from: a new one asks for a
          code from your email.
        </Item>
        <Item title="Where you sign in">
          The browser and system of each sign-in, its time and its IP address: to show you &quot;My
          devices&quot;, and to notice a sign-in that is not yours.
        </Item>
        <Item title="What you agreed to">
          That you are 18 or older and that you agreed to this notice, with its version, the time,
          and whether it was at the sign-up or with an invite: to be able to show it.
        </Item>
        <Item title="What is done in your account">
          An audit trail of the changes that matter, such as a new authenticator: to answer you, and
          to find misuse.
        </Item>
        <Item title="Emails to you">
          That an email about your account went to our email company, or failed, and when. Of an
          email with a code: that one went, not to whom. We send no advertising.
        </Item>
        <Item title="Limits against misuse">
          How often a browser, an IP address or an email asks for a code or tries to sign in: so
          that nobody guesses their way in.
        </Item>
      </Items>
    ),
  },
  {
    title: 'Your business and its documents',
    body: (
      <>
        <Text>
          Only once you apply to sell. The app shows you this part again before it takes anything,
          and asks for your consent to it with a tick of its own.
        </Text>
        <BusinessNotice />
      </>
    ),
  },
  {
    title: 'The staff of a store',
    body: (
      <Items>
        <Item title="If you work in the store of someone else">
          We keep which store it is, your role, who gave it to you, and its first and last day: to
          let you do that work and nothing more. The Account Owner of the store sees your name, your
          email, your role with its days, and whether you have an authenticator app. They can change
          your role or end it, never read your password or your codes.
        </Item>
        <Item title="If the store is yours">
          Whoever you give a role sees the name of your business, its brands, its states and their
          GSTINs: not your documents, and not the rest of your application.
        </Item>
      </Items>
    ),
  },
  {
    title: 'On what ground',
    body: (
      <Text>
        Your consent, which you give with the tick on the sign-up form or as you accept an invite,
        and for your business with the tick before your application. Where a law itself asks us to
        keep or to hand over something, that law is the ground (section 7 of the Digital Personal
        Data Protection Act, 2023).
      </Text>
    ),
  },
  {
    title: 'Health',
    body: <Text>We ask for nothing about your health in this app.</Text>,
  },
  {
    title: 'Children',
    body: (
      <Text>
        An account is only for a person of 18 or older. If we learn that one is a child&apos;s, we
        close it and erase its data.
      </Text>
    ),
  },
  {
    title: 'Who else gets it',
    body: (
      <Items>
        <Item title="The store you work in">
          If you work in the store of someone else, its Account Owner, as said above.
        </Item>
        <Item title="Companies that work for us">
          Those that run our servers and databases, bring you this website and deliver our emails.
          They may use your data only for that work.
        </Item>
        <Item title="The law">
          A court or a government office, when a law asks us to hand something over.
        </Item>
        <Item title="Nobody else">We do not sell your data or give it to advertisers.</Item>
      </Items>
    ),
  },
  {
    title: 'Where it is',
    body: (
      <Text>
        On servers in Singapore. Our encrypted backups are on a computer of our own, and our emails
        go out through a company whose servers are in the European Union. The documents of your
        business are with a provider in the European Union (the Netherlands). When you add products,
        their photos will be with one in the United States.
      </Text>
    ),
  },
  {
    title: 'For how long',
    body: (
      <Items>
        <Item title="Your account">
          While it is open. To close it, write to the contact below. Once it is closed, it is gone
          from the app; the email stays 7 days more, to tell you that it is done. An encrypted copy
          stays locked away for {HOLD_DAYS} days (a year, from about May 2027), opens only for a
          demand by law, and is then erased.
        </Item>
        <Item title="A role in the store of someone else">
          Once it ends, you cannot sign in. Your account stays {STORE_STAFF_KEPT_DAYS} days, so that
          a role can be given to you again, and is then closed as above.
        </Item>
        <Item title="A sign-up that you do not finish">Gone by itself within an hour.</Item>
        <Item title="An invite that you do not accept">
          Gone when it is cancelled, or by itself {INVITE_KEEP_DAYS} days after its code ends.
        </Item>
        <Item title="Records of sign-ins and of security">
          One year; the technical logs of our servers {HOLD_DAYS} days (a year, from about May
          2027).
        </Item>
        <Item title="The audit trail">Two years.</Item>
        <Item title="Records of the emails to you">30 days.</Item>
        <Item title="Backups">
          Our encrypted backups can have what is erased from the app until a newer one takes their
          place.
        </Item>
      </Items>
    ),
  },
  {
    title: 'How it is kept safe',
    body: (
      <Text>
        Every connection is encrypted. The Account Owner of a store, and the staff who work with its
        goods or its money, sign in with a code from an authenticator app each time. Other staff
        need a code from their email in a new browser, or can choose an authenticator app too. Only
        the staff whose work needs it can see your data, and what they change is in the audit trail.
      </Text>
    ),
  },
  {
    title: 'Your rights',
    body: (
      <Text>
        You can ask what we keep about you and whom we gave it to, have it corrected, have it
        erased, and complain. We answer within 90 days. Naming someone who uses these rights for you
        after your death will come later.
      </Text>
    ),
  },
  {
    title: 'If you change your mind',
    body: (
      <Text>
        You can take your consent back at any time: write to the contact below. We then close your
        account, so you cannot use this app or sell here any more. If the store is yours, the
        accounts of its staff close with it. What was done before that stays lawful.
      </Text>
    ),
  },
  {
    title: 'Contact and complaints',
    body: (
      <Items>
        <Item title="Grievance Officer">
          [GRIEVANCE_OFFICER: DUMMY]. Questions about your data, your rights and your complaints all
          go here.
        </Item>
        <Item title="Data Protection Board of India">
          If our answer does not settle it, you can complain to the Board.
        </Item>
        <Item title="Consent Managers">
          Once the Board has registered them, you will be able to use one with us.
        </Item>
      </Items>
    ),
  },
  {
    title: 'Cookies and your browser',
    body: (
      <Text>
        Two cookies keep you signed in. A third recognises your browser for the limits against
        misuse and for the browsers you signed in from, and goes a year after your last sign-in or
        sign-up; our own record of that browser goes 400 days after it. Your browser also remembers
        how you set the screen, such as the dark theme. There is no advertising and nobody
        else&apos;s analytics here.
      </Text>
    ),
  },
  {
    title: 'If data leaks',
    body: (
      <Text>
        If a leak touches your data, we tell you without delay, by email and in the app: what
        happened, what it can mean for you, and what to do.
      </Text>
    ),
  },
  {
    title: 'Testers',
    body: (
      <Text>
        Beautinique is a demo, and only invited people have an account. This notice and these rights
        are yours all the same.
      </Text>
    ),
  },
  {
    title: 'Changes',
    body: (
      <Text>
        This is version {DATA_NOTICE_VERSIONS[APP]}. A new version has a new number and date here.
        Before we use your data for something new, such as the account your money goes to, we ask
        you again.
      </Text>
    ),
  },
];

/** `/data-notice`: the sellers' Data notice, open to everyone. */
export function DataNotice() {
  const contents = useId();
  const idOf = (index: number) => `notice-${String(index + 1)}`;
  return (
    <main id={MAIN_ID} className="min-h-dvh bg-background">
      <article className="mx-auto flex w-full max-w-reading flex-col gap-6 px-gutter py-10">
        <header className="flex flex-col gap-3">
          <p className="font-display text-xl font-semibold text-brand-gradient">
            Beautinique Seller
          </p>
          <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
            Data notice
          </h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-foreground-muted">
            <Badge tone="warning">DUMMY</Badge>
            <span>
              Version {DATA_NOTICE_VERSIONS[APP]}, {formatDate(NOTICE_DATE)}
            </span>
          </p>
          <p className="text-foreground-muted">
            What this app keeps about you, why, and what you can do about it. Read it before you
            make your account.
          </p>
        </header>
        <Alert tone="warning" title="A draft, for a demo">
          No licensed lawyer has checked this text yet.
        </Alert>
        <nav aria-labelledby={contents} className="flex flex-col gap-2">
          <h2 id={contents} className="text-sm font-semibold text-foreground-muted">
            In this notice
          </h2>
          <ol className="grid list-decimal gap-x-6 gap-y-1 ps-6 text-sm sm:grid-cols-2">
            {SECTIONS.map(({ title }, index) => (
              <li key={title}>
                <a
                  href={`#${idOf(index)}`}
                  className="inline-flex min-h-8 items-center rounded-sm text-brand-text underline-offset-4 hover:underline focus-visible:focus-ring"
                >
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {SECTIONS.map(({ title, body }, index) => (
          <Card
            key={title}
            title={`${String(index + 1)}. ${title}`}
            id={idOf(index)}
            index={Math.min(index, 6)}
            headingLevel={2}
            className="scroll-mt-6"
          >
            {body}
          </Card>
        ))}
        <p className="text-center text-sm text-foreground-muted">
          <Link href={AUTH_PATHS.signUp}>Create your account</Link>
        </p>
      </article>
    </main>
  );
}

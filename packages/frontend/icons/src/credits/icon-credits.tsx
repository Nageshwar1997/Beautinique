import { type ReactElement, useId } from 'react';

import { ICON_SETS } from './sets.ts';

export interface IconCreditsProps {
  /** The level of the "Icons" heading on the Credits page; each set's name is one level below. */
  headingLevel?: 2 | 3;
}

const LINK =
  'font-medium text-brand-text underline underline-offset-2 hover:text-brand-hover focus-visible:focus-ring rounded-xs';

/**
 * The icons' part of an app's Credits page (DESIGN DS-6.15, D-436): every set this package copies
 * from, with its author, license, changes and full license notice.
 */
export function IconCredits({ headingLevel = 2 }: IconCreditsProps): ReactElement {
  const id = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const SetHeading = headingLevel === 2 ? 'h3' : 'h4';
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <Heading id={id} className="text-xl font-semibold text-foreground">
        Icons
      </Heading>
      <ul className="flex flex-col gap-6">
        {ICON_SETS.map((set) => (
          <li key={set.prefix} className="flex flex-col gap-2">
            <SetHeading className="text-lg font-semibold text-foreground">{set.name}</SetHeading>
            <p className="text-sm text-foreground-muted">
              By{' '}
              <a className={LINK} href={set.author.url} rel="noreferrer">
                {set.author.name}
              </a>
              , licensed under{' '}
              <a className={LINK} href={set.license.url} rel="noreferrer">
                {set.license.title}
              </a>
              . {set.changes}
            </p>
            <details className="group rounded-md border border-border bg-surface-muted">
              <summary className="cursor-pointer rounded-md px-3 py-2 text-sm font-medium text-foreground focus-visible:focus-ring">
                License notice
              </summary>
              <pre className="max-h-80 overflow-auto px-3 pb-3 font-sans text-xs whitespace-pre-wrap text-foreground-muted">
                {set.notice}
              </pre>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

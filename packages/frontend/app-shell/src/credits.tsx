import { Link } from '@beautinique/frontend-components';
import { FONT_CREDITS } from '@beautinique/frontend-styles';
import { useId, type ReactNode } from 'react';

// The one Credits page of every app (docs/DESIGN.md DS-6.15, D-350): each package gives its own
// credit component, and the app passes those of the packages it uses (now `IconCredits` of
// `frontend-icons`). The fonts come from `frontend-styles`, which every app uses.

/** The fonts: name, copyright, the OFL 1.1 and what the build changed, laid out as `IconCredits`. */
export function FontCredits({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const Item = headingLevel === 2 ? 'h3' : 'h4';
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <Heading id={id} className="text-xl font-semibold text-foreground">
        Fonts
      </Heading>
      <ul className="flex flex-col gap-6">
        {FONT_CREDITS.map((font) => (
          <li key={font.family} className="flex flex-col gap-2">
            <Item className="text-lg font-semibold text-foreground">{font.family}</Item>
            <p className="text-sm wrap-anywhere text-foreground-muted">
              {font.copyright}. Licensed under{' '}
              <Link href={font.licenseUrl}>SIL Open Font License 1.1</Link>. {font.changes}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface CreditsPageProps {
  /** The credit components of the packages the app uses, such as `<IconCredits headingLevel={2} />`. */
  children?: ReactNode;
}

/** The Credits page; its link sits in the account menu, next to Help (DS-8.10). */
export function CreditsPage({ children }: CreditsPageProps) {
  return (
    <article className="mx-auto flex w-full max-w-reading flex-col gap-8 px-gutter py-8">
      <header className="flex flex-col gap-2">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Credits
        </h1>
        <p className="text-foreground-muted">
          The open work this app is built with, and the licenses it comes under.
        </p>
      </header>
      {children}
      <FontCredits />
      <p className="text-sm text-foreground-muted">
        Brand names and logos are trademarks of their owners.
      </p>
    </article>
  );
}

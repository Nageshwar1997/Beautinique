import { Link } from '@beautinique/frontend-components';
import { BackIcon } from '@beautinique/frontend-icons';
import type { ReactNode } from 'react';

export interface SubPageProps {
  title: string;
  about: string;
  /** Beside the title, such as how far it is. */
  aside?: ReactNode;
  children: ReactNode;
}

/** A page that Home leads to: the way back, its title, and what it is about. */
export function SubPage({ title, about, aside, children }: SubPageProps) {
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
          {aside}
        </div>
        <p className="text-foreground-muted">{about}</p>
      </header>
      {children}
    </div>
  );
}

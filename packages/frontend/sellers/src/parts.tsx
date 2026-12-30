import type { UiError } from '@beautinique/frontend-api-client';
import { Alert, Badge } from '@beautinique/frontend-components';
import type { SellerAnswerStop, SellerMark } from '@beautinique/shared-contracts';

import type { Problem } from './checks.ts';
import { MARK_WORDS, SECTION_TITLES, STOP_WORDS, reasonWords } from './words.ts';

// The parts that the lists, the page of an application and the new states share.

/** What to look at first, short: "Late", "Same brand", "Related party". */
export function Marks({ late, marks }: { late: boolean; marks: readonly SellerMark[] }) {
  return (
    <>
      {late ? (
        <Badge tone="error" dot>
          Late
        </Badge>
      ) : null}
      {marks.map((mark) => (
        <Badge key={mark} tone={mark === 'relatedParty' ? 'info' : 'warning'}>
          {MARK_WORDS[mark].short}
        </Badge>
      ))}
    </>
  );
}

/** Why the person cannot give this answer (D-553 rules 3 and 11). */
export function StopNote({ stop }: { stop: SellerAnswerStop }) {
  const { title, about } = STOP_WORDS[stop];
  return (
    <Alert tone="info" title={title}>
      {about}
    </Alert>
  );
}

/** An answer that the server did not take, with its reference. */
export function Failure({ failure }: { failure: UiError | undefined }) {
  if (failure === undefined) return null;
  return (
    <Alert tone="error" live title={failure.message}>
      {failure.requestId === undefined ? null : <p>Ref {failure.requestId}</p>}
    </Alert>
  );
}

/** What is wrong with each part, as the seller reads it. */
export function Problems({ problems }: { problems: readonly Problem[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {problems.map(({ section, reason, note }) => (
        <li key={section} className="flex flex-col gap-0.5">
          <span className="font-medium text-foreground">{SECTION_TITLES[section]}</span>
          <span>{reasonWords(reason)}</span>
          {note === null ? null : (
            <span className="wrap-anywhere text-foreground-muted">{note}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

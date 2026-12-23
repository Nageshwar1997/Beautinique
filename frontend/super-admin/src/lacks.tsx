import { gapLines, type Lacking } from '@beautinique/frontend-areas';
import { WarningIcon } from '@beautinique/frontend-icons';

/** What a place still needs, each on its line; an icon and words, never colour alone. */
export function Lacks({ its, isOn }: { its: Lacking; isOn: boolean }) {
  const lacks = gapLines(its);
  if (lacks.length === 0) return <span className="text-foreground-muted">Nothing</span>;
  return (
    <ul className="flex flex-col gap-1">
      {lacks.map(({ gap, text }) => (
        <li key={gap} className="flex items-start gap-1.5">
          <WarningIcon
            size={16}
            className={`mt-0.5 shrink-0 ${isOn ? 'text-warning-subtle-foreground' : 'text-foreground-muted'}`}
          />
          <span>
            {/* On, it is a warning to act on; off, only what is left to do (D-022). */}
            {isOn ? <span className="sr-only">Warning: </span> : null}
            {text}
          </span>
        </li>
      ))}
    </ul>
  );
}

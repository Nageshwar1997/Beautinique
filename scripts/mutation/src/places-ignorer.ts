// A StrykerJS ignorer plugin for a rerun of timed-out mutants (`npm run mutation -- --timeouts`,
// docs/MUTATION_TIMEOUTS.md, D-472). Stryker's `mutate` range takes every mutant inside it, so the
// range of a `{}` mutant of a block would take each mutant of that block too, and each loop among
// them waits out the long timeout. This plugin leaves out every node that is not a place of the
// rerun and holds none: only the places' own nodes are mutated. Stryker loads it by its path, in
// its own process; it imports nothing, so loading it costs nothing.

/** Where the rerun's places come from: JSON of `PlaceSpan[]`, set by the CLI for one run. */
export const PLACES_ENV = 'BQ_MUTATION_PLACES';

/** The plugin's name, for Stryker's `ignorers` option. */
export const PLACES_IGNORER = 'beautinique-places';

/** A span of code as Babel gives it: lines from 1, columns from 0. */
export interface PlaceSpan {
  start: { line: number; column: number };
  end: { line: number; column: number };
}

/** The part of Babel's `NodePath` the plugin reads. */
interface NodePathLike {
  node: { loc?: PlaceSpan | null };
}

const before = (a: PlaceSpan['start'], b: PlaceSpan['start']): boolean =>
  a.line < b.line || (a.line === b.line && a.column <= b.column);

/** Whether `outer` holds all of `inner` (the same span holds itself). */
export function holds(outer: PlaceSpan, inner: PlaceSpan): boolean {
  return before(outer.start, inner.start) && before(inner.end, outer.end);
}

export const IGNORE_REASON = 'Not a place of this rerun of timeouts.';

/** An ignorer that keeps a node only when it is one of the places or holds one. */
export function placesIgnorer(places: readonly PlaceSpan[]): {
  shouldIgnore(path: NodePathLike): string | undefined;
} {
  return {
    shouldIgnore(path) {
      const loc = path.node.loc;
      // A node Babel made itself has no place in the file: it is left as Stryker finds it.
      if (loc === undefined || loc === null) return undefined;
      return places.some((place) => holds(loc, place)) ? undefined : IGNORE_REASON;
    },
  };
}

// The places of a file are few (the timeouts of one package), so a plain scan of them per node is
// enough. They are parsed again only when the variable changes: one process runs a rerun's places
// one after another, each with its own variable, and Node keeps a module loaded by its path, so a
// copy made once would keep the first place's spans and leave out every later place's own node.
let fromEnv: { raw: string; ignorer: ReturnType<typeof placesIgnorer> } | undefined;

function ignorerOfEnv(): ReturnType<typeof placesIgnorer> {
  const raw = process.env[PLACES_ENV] ?? '[]';
  if (fromEnv?.raw !== raw)
    fromEnv = { raw, ignorer: placesIgnorer(JSON.parse(raw) as PlaceSpan[]) };
  return fromEnv.ignorer;
}

/** What Stryker reads of a plugin module (`declareValuePlugin(PluginKind.Ignore, ...)`). */
export const strykerPlugins = [
  {
    kind: 'Ignore',
    name: PLACES_IGNORER,
    value: {
      shouldIgnore(path: NodePathLike): string | undefined {
        return ignorerOfEnv().shouldIgnore(path);
      },
    },
  },
];

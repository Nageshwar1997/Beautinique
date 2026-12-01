// The containers of mutation runs: a compose project of their own, MongoDB in memory and ports of
// their own, so a run never touches the development containers or their data (docs/OPERATIONS.md
// §1 rule 5, D-472). compose.yaml moves its ports with these variables, and the tests read them. On
// the secondary the project's SSH tunnel is remembered apart too (tunnelStateFile), beside the development one.
export const MUTATION_CONTAINERS: Readonly<Record<string, string>> = Object.freeze({
  COMPOSE_PROJECT_NAME: 'beautinique-mutation',
  BQ_DATA_IN_MEMORY: 'true',
  BQ_MONGO_PORT: '27018',
  BQ_VALKEY_PORT: '6380',
});

/** The infra CLI's arguments (`npm run infra:up -- backend`, `npm run infra:down`). */
export const INFRA_UP = ['scripts/foundation/bin/infra.ts', 'up', 'backend'];
export const INFRA_DOWN = ['scripts/foundation/bin/infra.ts', 'down'];

/** The environment of the infra CLI and the tests: the caller's, with the mutation project's. */
export function mutationEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...env, ...MUTATION_CONTAINERS };
}

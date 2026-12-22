// A client of `frontend-api-client` whose routes answer from the test or the playground: the same
// methods, with no network. The real client is tested in its own package; an app's E2E runs it
// against the gateway.

/** What a route answers with: a value, or a promise that fails with the client's own error. */
export type FakeReply = (input: never) => unknown;

/** The part of a route the fake reads. */
export interface FakeRoute {
  id: string;
}

export interface FakeApiClient<Name extends string> {
  /** The client, in the shape `createApiClient` makes: cast it to the app's own client type. */
  client: unknown;
  /** The inputs a route was called with, in order. */
  inputs: (name: Name) => unknown[];
  /** Gives a route another answer from now on. */
  reply: (name: Name, reply: FakeReply) => void;
}

/**
 * Makes a client of these routes that answers with `replies`. A call of a route with no answer
 * fails with its name, so a test that forgot one says which.
 */
export function fakeApiClient<Routes extends Readonly<Record<string, FakeRoute>>>(
  routes: Routes,
  replies: Partial<Record<keyof Routes & string, FakeReply>> = {},
): FakeApiClient<keyof Routes & string> {
  type Name = keyof Routes & string;
  const calls: { name: Name; input: unknown }[] = [];
  const answers = new Map<Name, FakeReply>(Object.entries(replies) as [Name, FakeReply][]);
  const methods = (Object.entries(routes) as [Name, FakeRoute][]).map(([name, route]) => {
    const call = async (input?: unknown) => {
      calls.push({ name, input });
      const answer = answers.get(name);
      if (answer === undefined) throw new Error(`No answer was given for ${name}.`);
      return await (answer as (input: unknown) => unknown)(input);
    };
    const routeKey = ['fake', route.id];
    const key = (input?: unknown) => [...routeKey, input ?? null];
    const method = Object.assign(call, {
      route,
      routeKey,
      key,
      query: (input?: unknown) => ({ queryKey: key(input), queryFn: () => call(input) }),
      mutation: () => ({ mutationKey: routeKey, mutationFn: call }),
    });
    return [name, method] as const;
  });
  return {
    client: Object.fromEntries(methods),
    inputs: (name) => calls.filter((call) => call.name === name).map((call) => call.input),
    reply: (name, reply) => {
      answers.set(name, reply);
    },
  };
}

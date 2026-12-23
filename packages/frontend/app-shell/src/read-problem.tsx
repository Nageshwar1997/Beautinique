import { toUiError } from '@beautinique/frontend-api-client';
import { Alert, Button } from '@beautinique/frontend-components';

export interface ReadProblemProps {
  /** The read, as TanStack Query's `useQuery` gives it. */
  page: {
    isError: boolean;
    /** It failed, and no earlier read gave anything. */
    isLoadingError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  /** The route of the read. */
  route: Parameters<typeof toUiError>[1];
  /** What was read, to start the title with: "The settings". */
  what: string;
}

/**
 * A read that failed, above what it is for, with a way to try again; nothing while it is well. What
 * an earlier read gave stays on the page (DS-6.4), and with it a dialog and its typed values
 * (DS-6.11), so the message says that it is from before.
 */
export function ReadProblem({ page, route, what }: ReadProblemProps) {
  if (!page.isError) return null;
  const { message } = toUiError(page.error, route);
  return (
    <Alert
      tone="error"
      title={`${what} did not load${page.isLoadingError ? '' : ' again'}`}
      action={
        <Button variant="secondary" size="sm" onPress={() => void page.refetch()}>
          Try again
        </Button>
      }
    >
      {page.isLoadingError ? message : `What you see is from before. ${message}`}
    </Alert>
  );
}

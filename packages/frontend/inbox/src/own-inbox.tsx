import { BoxList } from './box-list.tsx';
import { useInboxClient } from './provider.tsx';

export interface OwnInboxProps {
  /** What comes into it in this app, in one line under the title. */
  about: string;
}

/** The Inbox page of a person's own notifications (D-549), for the route `/inbox`. */
export function OwnInbox({ about }: OwnInboxProps) {
  const client = useInboxClient();
  return (
    <div className="mx-auto flex w-full max-w-224 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Inbox
        </h1>
        <p className="text-foreground-muted">{about}</p>
      </header>
      <section aria-labelledby="own-inbox" className="flex flex-col gap-4">
        <h2 id="own-inbox" className="sr-only">
          Your notifications
        </h2>
        <BoxList
          routes={{ list: client.inbox, unread: client.inboxUnread, read: client.inboxRead }}
          name="your inbox"
          rows="notifications"
          empty="Nothing here yet."
        />
      </section>
    </div>
  );
}

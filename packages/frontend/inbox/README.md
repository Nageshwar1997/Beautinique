# @beautinique/frontend-inbox

The inbox of Beautinique's staff apps: the bell with its unread count, a person's own notifications, and the rows, the detail and the list that Master's alert boxes share.

## Install

```sh
npm install @beautinique/frontend-inbox react-router motion @tanstack/react-query zod
```

Import the Tailwind CSS of this package and of the packages it renders in every app and playground, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-styles/tailwind.css';
@import '@beautinique/frontend-icons/tailwind.css';
@import '@beautinique/frontend-components/tailwind.css';
@import '@beautinique/frontend-authz/tailwind.css';
@import '@beautinique/frontend-api-client/tailwind.css';
@import '@beautinique/frontend-app-shell/tailwind.css';
@import '@beautinique/frontend-areas/tailwind.css';
@import '@beautinique/frontend-inbox/tailwind.css';
```

## Usage

The page and the bell work inside the staff session of `@beautinique/frontend-auth-ui`, with the app's own client:

```tsx
import { createApiClient } from '@beautinique/frontend-api-client';
import { INBOX_ROUTES, InboxProvider, OwnInbox, OwnInboxBell } from '@beautinique/frontend-inbox';

const client = createApiClient({
  app: 'admin',
  appVersion: APP_VERSION,
  routes: { ...DASHBOARD_AUTH_ROUTES, ...INBOX_ROUTES },
  refreshRoute: DASHBOARD_REFRESH_ROUTE,
});

const pages = [
  {
    path: 'inbox',
    element: <OwnInbox about="What needs you in your sub-districts, the newest first." />,
  },
];

<InboxProvider client={client}>
  <DashboardSession nav={nav} actions={<OwnInboxBell />} />
</InboxProvider>;
```

## API

- `INBOX_ROUTES`: the routes of a person's own inbox, to spread into the app's client; `InboxClient` is a client with them.
- `InboxProvider` (`client`): the client, for the page and the bell.
- `OwnInbox` (`about`): the page, for the route `/inbox` (`INBOX_PATH`). A row opens what happened, marks it read and leads to the page of the place it is about; one that was put right says "Resolved".
- `OwnInboxBell`: the bell for the app's header, asking again every minute while the tab is seen. It shows nothing to a person without `INBOX_PERMISSION`.
- `InboxBell` (`unread`): the bell alone, for an app that counts by itself (Master's two boxes).
- `BoxList` (`routes`, `name`, `rows`, `empty`, `open?`): the list of any inbox with these three routes, with "Load more". It is read again each time the page is opened, and while it is open as the count of its `unread` route grows, which the bell asks for. With `open` it shows only what is not put right yet, for the routes that take it (Master's boxes).
- `InboxRow`, `ItemSheet`, `SeverityBadge` and `useUnread` (`route`, `{ enabled, poll? }`): the parts of a list, for a page that shows some of an inbox. `ItemSheet` takes `isGone` for an alert that left a list of the open ones while its detail was open: it says "Since you opened it". `InboxItem` is an item.

Who gets a notification is the server's to decide: an inbox has what the service put in it.

## Development

- `npm test -w @beautinique/frontend-inbox`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-inbox`: the playground in Chromium (port 4322), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-inbox`: the playground (port 5184), a person's own inbox and an alert box.

## Visibility

Really: **private**. It is the inside of three staff apps and has no use outside them; it holds no secret and decides nothing (the server checks every account and permission). Every package is published publicly (D-445); this is only to understand it.

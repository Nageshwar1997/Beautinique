# @beautinique/frontend-sellers

The sellers' applications in Beautinique's staff apps: Seller Ops' lists, the page of an application with its answer, appeals and new states, and the parts of an application that the Seller app shows too.

## Install

```sh
npm install @beautinique/frontend-sellers react-router motion @tanstack/react-query react-hook-form zod
```

Import the Tailwind CSS of this package and of the packages it renders in every app and playground, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-styles/tailwind.css';
@import '@beautinique/frontend-icons/tailwind.css';
@import '@beautinique/frontend-components/tailwind.css';
@import '@beautinique/frontend-forms/tailwind.css';
@import '@beautinique/frontend-authz/tailwind.css';
@import '@beautinique/frontend-api-client/tailwind.css';
@import '@beautinique/frontend-app-shell/tailwind.css';
@import '@beautinique/frontend-areas/tailwind.css';
@import '@beautinique/frontend-sellers/tailwind.css';
```

## Usage

The pages work inside the staff session of `@beautinique/frontend-auth-ui`, with the app's own client. An app that answers sellers gives its client as `answers` too; one that only reads them leaves it out, and has no way to answer or to open a document:

```tsx
import { createApiClient } from '@beautinique/frontend-api-client';
import {
  ApplicationPage,
  SELLERS_ANSWER_ROUTES,
  SELLERS_READ_ROUTES,
  SellersBadge,
  SellersPage,
  SellersProvider,
} from '@beautinique/frontend-sellers';

const client = createApiClient({
  app: 'admin',
  appVersion: APP_VERSION,
  routes: { ...DASHBOARD_AUTH_ROUTES, ...SELLERS_READ_ROUTES, ...SELLERS_ANSWER_ROUTES },
  refreshRoute: DASHBOARD_REFRESH_ROUTE,
});

const nav = [{ id: 'sellers', label: 'Sellers', href: '/sellers', badge: <SellersBadge /> }];
const pages = [
  { path: 'sellers', element: <SellersPage about="Who wants to sell here, the oldest first." /> },
  { path: 'sellers/:applicationId', element: <ApplicationPage /> },
];

<SellersProvider client={client} answers={client}>
  <DashboardSession nav={nav} />
</SellersProvider>;
```

## API

For the staff apps:

- `SELLERS_READ_ROUTES` and `SELLERS_ANSWER_ROUTES`: the routes to spread into the app's client; `SellersReadClient` and `SellersAnswerClient` are clients with them.
- `SellersProvider` (`client`, `answers?`): the clients, for the pages and the badge. What a person may do is by their permissions on top of it.
- `SellersPage` (`about`): the lists, a tab each: "To check", "Appeals", "Sent back", "Approved" and "New states". The tab is in the address (`?view=appeals`). New states are answered there.
- `ApplicationPage`: the page of one application, for the route `/sellers/:applicationId`. Each part with its documents is said to look right or to need a change; "Approve" is for one whose every part looks right, "Send it back" takes a reason for each part that does not. An appeal is answered below it. After an answer it leads to the next one.
- `SellersBadge`: how many wait for the person, for the menu (`badge` of a `ShellNavItem`), asked again every minute while the tab is seen. Nothing for a person who answers no seller.
- `SELLERS_PATH`, `SELLERS_PERMISSION`, `SELLERS_VIEWS`, `applicationHref` (`applicationId`) and `viewHref` (`view`): the addresses, and the permission to read.

For any app that shows an application, the Seller app too:

- `BusinessDetails`, `BrandDetails`, `GstDetails` and `ContactsDetails`: what a part says. `Details` with a `Detail` (`label`) for each line is what they are made of.
- `DocumentList` (`label`, `documents`, `open?`): documents with their type and size. `open` answers with a link that lasts some minutes; without it they are only named.
- `documentsOf` (`documents`, `kind`, `stateCode`), `documentItem`, `documentWords`, `isImage`, `DOCUMENT_TYPES`, `SECTION_TITLES`, `RELATION_WORDS` and `reasonWords`: the words.

Who may read, open and answer is the server's to decide: it checks every account and permission, stops a person with a seller of their own (docs/RULES.md SR-036) and writes each opened document and each answer to the audit trail.

## Development

- `npm test -w @beautinique/frontend-sellers`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-sellers`: the playground in Chromium (port 4323), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-sellers`: the playground (port 5185), as a Seller Ops Lead has the pages.

## Visibility

Really: **private**. It is the inside of three apps and has no use outside them; it holds no secret and decides nothing (the server checks every account and permission). Every package is published publicly (D-445); this is only to understand it.

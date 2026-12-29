# @beautinique/frontend-areas

The pages of Beautinique's areas that more than one staff app shows: choosing a district or a sub-district, a sub-district's page with its hub, its switch and its pincodes, and the form of a hub or a warehouse. Admin and Super Admin render the same pages.

## Install

```sh
npm install @beautinique/frontend-areas react-router motion @tanstack/react-query react-hook-form zod
```

Import the Tailwind CSS of this package and of the packages it renders in every app and playground, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-styles/tailwind.css';
@import '@beautinique/frontend-icons/tailwind.css';
@import '@beautinique/frontend-components/tailwind.css';
@import '@beautinique/frontend-forms/tailwind.css';
@import '@beautinique/frontend-data-table/tailwind.css';
@import '@beautinique/frontend-authz/tailwind.css';
@import '@beautinique/frontend-api-client/tailwind.css';
@import '@beautinique/frontend-app-shell/tailwind.css';
@import '@beautinique/frontend-auth-ui/tailwind.css';
@import '@beautinique/frontend-areas/tailwind.css';
```

## Usage

The pages work inside the staff session of `@beautinique/frontend-auth-ui`, with the app's own client:

```tsx
import { createApiClient } from '@beautinique/frontend-api-client';
import {
  AREA_ROUTES,
  AreasProvider,
  Choose,
  HUB_ROUTES,
  SubDistrictPage,
} from '@beautinique/frontend-areas';

const client = createApiClient({
  app: 'admin',
  appVersion: APP_VERSION,
  // `HUB_ROUTES` only in the app that keeps a hub's record: without it the hub is read only.
  routes: { ...DASHBOARD_AUTH_ROUTES, ...AREA_ROUTES, ...HUB_ROUTES },
  refreshRoute: DASHBOARD_REFRESH_ROUTE,
});

const pages = [
  { index: true, element: <Choose level="subDistrict" /> },
  { path: 'sub-districts/:code', element: <SubDistrictPage /> },
];

<AreasProvider client={client}>
  <RouterProvider router={router} />
</AreasProvider>;
```

## API

- `AREA_ROUTES`, `HUB_ROUTES`: the routes the pages call, to spread into the app's client; `AreasClient` is a client with them.
- `ArchiveSite` (`what`, `site`, `place`, `route`, `archive`, `readAgain`, `onArchived`, `focusAfter`): the "Archive" button of a hub or a main warehouse, with its question first. `archive` is given the id of the one the person was asked about, so another that took its place meanwhile stays. The hub's card has it already; an app's own card of a warehouse gives it the warehouse, or `null` while its district is on or closing.
- `DeliveryTab` (`client`): the delivery settings of India, a state, a district or a sub-district, for the app that changes them. Its client has `DELIVERY_ROUTES` (`DeliveryClient`), and it needs no `AreasProvider`; the place stays in the address (`?state=27&district=490`). `useDeliveryRefresh(client)` is for the page's "Refresh".
- `DeliveryCard` (`page`, `route`, `index`): the same settings read only, each with the area it comes from. `SubDistrictPage` has it already; for a page of a district, spread `DISTRICT_DELIVERY_ROUTES` into the client.
- `AreasProvider` (`client`), `useAreasClient`, `useAreaRefresh`: the client, and reading again all the pages show after a change. `refresh(waitFor)` waits only for the routes it names: a form puts its own answer in the page and closes on it, and a pincode's dialog waits for its own list, so that the focus finds the new one.
- `Choose` (`level`: `district` or `subDistrict`): the first page. The person's only place opens at once; with more they choose it, a state-wide role from the states down. `ChooseAnother` is the way back to it, and `districtHref` and `subDistrictHref` are the addresses.
- `ChooseState`, `ChooseAnotherState`, `stateHref`: the same for the page of a state, for a role with a whole state.
- `SubDistrictPage` (`districtHref?`): for the route `/sub-districts/:code`. With `districtHref` the page leads up to its district; without it "Change" goes back to the choice.
- `PlacePage`, `PlaceHeader`, `PlaceLoading`: the frame of a place's page, for an app's own (Super Admin's district).
- `SwitchDialog`, `Readiness`, `SwitchBadge`, `LiveBadge`, `gapLines`, `lastChange`, `ofWords`, `toLookWords`: a switch with its reason and fresh code, and what a place lacks, in words.
- `formatCount`: a count the `en-IN` way, "1,23,456". `times` is how often, in words: "Once", "3 times".
- `ClosingNote` (`closing`, `open`, `canKeep`): a place that is closing: since when, what is open there and when it goes off. `canKeep` is whether the person may turn its switch: only then it says "Keep it open". `openWords` says the open orders and returns.
- `switchAct`, `SWITCH_WORDS`, `switchTitle`, `switchedWords`: what the switch does next (`on`, `off` or `keep`), and its words on the button, the dialog and the toast.
- `useSubmitChange`: runs a form's change (`form`, `route`, `onSending`, `work`): a failure goes to the form and its fields, a code not given leaves the form as it was, and with no answer (`NO_WORD_KINDS` of the client) all that the page shows is read again, for the change may have been made.
- `SiteForm`, `SiteRecord`, `pincodeNote`: the record of a hub or a warehouse with its people. The form says where the pincode of the address is, and the server refuses one of another state.
- `useOpened`, `LoadNewValues`: for a form that writes a whole record over. Its save sends the change that the form was opened with (`seen`); when the server refuses it because someone else changed the record (409 `CONFLICT`), what was typed stays and "Load the new values" puts the new record in the form. `SiteForm` has both.
- `ConfirmDialog`, `useFocusAfterChange`, `NextPageProblem`, `isReadAgain`: what the lists and dialogs of a staff app's own pages have in common: a question before an act, where the focus goes when its button goes with the change, and a "Load more" that failed. `dayWords` and `momentWords` are a day and a time in India, in words.

## Development

- `npm test -w @beautinique/frontend-areas`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-areas`: the playground in Chromium (port 4320), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-areas`: the playground (port 5182).

## Visibility

Really: **private**. It is the inside of two staff apps and has no use outside them; it holds no secret and decides nothing (the server checks every scope, reason and code). Every package is published publicly (D-445); this is only to understand it.

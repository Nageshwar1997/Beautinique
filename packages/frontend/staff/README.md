# @beautinique/frontend-staff

The Staff page of Beautinique's staff apps: the people whose roles a person gives, their places and last days, and the invites that wait. Master and Super Admin show the same page, each person with their own area alone. The Seller app makes the Staff page of a store from its parts: that one has other roles and no places.

## Install

```sh
npm install @beautinique/frontend-staff react-router motion @tanstack/react-query react-hook-form zod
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
@import '@beautinique/frontend-auth-ui/tailwind.css';
@import '@beautinique/frontend-areas/tailwind.css';
@import '@beautinique/frontend-staff/tailwind.css';
```

## Usage

The page works inside the staff session of `@beautinique/frontend-auth-ui`, with the app's own client:

```tsx
import { createApiClient } from '@beautinique/frontend-api-client';
import { STAFF_ROUTES, StaffPage, StaffProvider } from '@beautinique/frontend-staff';

const client = createApiClient({
  app: 'super-admin',
  appVersion: APP_VERSION,
  routes: { ...DASHBOARD_AUTH_ROUTES, ...STAFF_ROUTES },
  refreshRoute: DASHBOARD_REFRESH_ROUTE,
});

const pages = [
  {
    path: 'staff',
    element: <StaffPage about="The people whose role you give, in your own area." />,
  },
];

<StaffProvider client={client}>
  <RouterProvider router={router} />
</StaffProvider>;
```

## API

- `STAFF_ROUTES`: the routes the page calls, to spread into the app's client; `StaffClient` is a client with them.
- `StaffProvider` (`client`, `alsoRead?`): the client. `alsoRead` has the query keys of the app's own reads that a change of the staff makes old, such as who answers for a district.
- `StaffPage` (`about`, `people?`, `tabs?`): for the route `/staff`. The open tab and the role to look at are in the address. `people` is the People tab with what the app adds to it, and `tabs` come after People and Invites (Master's roles).
- `PeopleTab` (`part`, `role`, `roles?`, `action?`): the people. `roles` is for an app whose list has more than the roles the person gives, and `action` is one more button on a person's card (Master's reset of the authenticator).
- `useGivenRoles` (`enabled?`): the roles that the person may give, with those that Master made under them.
- `useReadPageAgain`: reads the people, the invites and the app's `alsoRead` again after a change of the app's own.
- `inviteHref(role, codes)`: the address of the invite form with its role and place chosen, for a place's own page. `STAFF_PATH` is the page's.
- `FindPeople` (`find`, `onFind`, `label?`): the "Name or email" search of a list, which never goes into the address. Master's list of the sellers has it too.
- `nameOf`, `ROLE_NAMES`, `underRole`, and the type `StaffMember`: a person's name, or their email until they have one, and the roles in words.

The parts of the page, for one with roles of its own (Seller's, D-554). They need the staff session, but no `StaffProvider`:

- `StaffFrame` (`about`, `views`, `refresh`): the page with its title, its tabs in the address and "Refresh". A view (`StaffView`) has its `id`, `label`, the `routeKey` of what it reads, and `show(part)`, where `part` is the region that takes the focus when a button has gone.
- `ListLoading` and `EmptyNote`: a list that loads, and one with nobody in it.
- `FormDialog` (`title`, `description`, `isOpen`, `focusAfter`, `onClose`, `children(onSending)`) with `FormButtons`: a form of one person, which stays while it is sent. `useLast` keeps the words of a dialog while it closes.
- `TakeAwayDialog`: the question before a role or an invite goes. When the answer was lost, it reads the list again and says how it went.
- `PersonFields`, `RoleField`, `LastDayField`, with `personChecks(today)`, `lastDayField(today)` and `lastDayMax(today)`: the fields of an invite and their checks, inside a `Form`.
- `InviteList` (`invites`, `calls`, `canChange`, `rows`, `part`): the invites that wait, each with "Send again" and "Cancel the invite". `invitedToast` is what an invite says once it is made.

What a person may see, give and take away is the server's to decide: the page shows what it answers.

## Development

- `npm test -w @beautinique/frontend-staff`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-staff`: the playground in Chromium (port 4321), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-staff`: the playground (port 5183).

## Visibility

Really: **private**. It is the inside of three apps and has no use outside them; it holds no secret and decides nothing (the server checks every scope, role and code). Every package is published publicly (D-445); this is only to understand it.

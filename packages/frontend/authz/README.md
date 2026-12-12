# @beautinique/frontend-authz

Permission-aware navigation, buttons and route guards for Beautinique apps; the server always decides.

## Install

```sh
npm install @beautinique/frontend-authz
```

Import the package's Tailwind CSS in every app and playground that shows its components, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-authz/tailwind.css';
```

## Usage

```tsx
import {
  Can,
  PermissionsProvider,
  RequirePermission,
  filterNav,
  usePermissions,
} from '@beautinique/frontend-authz';

// The permissions come from the identity session route, kept only in memory.
<PermissionsProvider permissions={session.permissions}>
  <App />
</PermissionsProvider>;

// A button they cannot use is hidden, not disabled.
<Can permission="identity.staff.invite">
  <Button>Invite staff</Button>
</Can>;

// A page: without the permission, the shell's PermissionDenied.
<RequirePermission
  permission="audit.entry.read"
  fallback={<PermissionDenied permission="audit.entry.read" />}
>
  <AuditPage />
</RequirePermission>;

// The sidebar: only the items this person can open.
const items = filterNav(NAV, usePermissions());
```

## API

- `PermissionsProvider` (`permissions`): the person's permissions in this app. Without a provider every check says no (fail closed).
- `useCan(name)`, `useCanAny(names)`, `useCanAll(names)` and `usePermissions()` (the three checks together). An empty list is never allowed.
- `Can` (`permission`, `anyOf` or `allOf`; `fallback?`): shows its children only with the permission; without it nothing, or `fallback`.
- `RequirePermission` (the same rule and a `fallback`): guards a page.
- `filterNav(items, check)`: the items of a nav tree the person can open, in order; a group shows only when it keeps an item. One pass, O(n); items that show keep their object.
- `createPermissionCheck(permissions)` and `allows(check, rule)`: the same checks outside React.
- `PermissionName`: `<service>.<resource>.<action>`, from `@beautinique/shared-contracts`; a wrong shape does not compile.

The screen only hides. The server decides on every call (docs/RULES.md CR-29): a page opened by its URL still gets a 403 from the API, and the shell shows PermissionDenied for it.

## Development

- `npm test -w @beautinique/frontend-authz`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-authz`: the playground in Chromium (port 4316), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-authz`: the playground (port 5178).

## Visibility

Really: **private**. It shows the shape of Beautinique's permissions model and how the screens use it. It holds no secret and decides nothing (the server does), so publishing it gives no access. Every package is published publicly (D-445); this is only to understand it.

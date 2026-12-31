# @beautinique/frontend-components

The base components of every Beautinique app, on react-aria-components with Tailwind variants and motion.

## Install

```sh
npm install @beautinique/frontend-components
```

Import the package's Tailwind CSS in every app and playground that shows its components, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-components/tailwind.css';
```

## Usage

`UiProvider` goes once around the app, with how much the app's family moves. The rest are single components:

```tsx
import {
  Button,
  Dialog,
  DialogTrigger,
  TextField,
  ToastRegion,
  UiProvider,
  createToastQueue,
} from '@beautinique/frontend-components';

const toasts = createToastQueue();

<UiProvider motion="staff" navigate={navigate} useHref={useHref}>
  <DialogTrigger>
    <Button variant="outline">Rename</Button>
    <Dialog
      title="Rename the shelf"
      footer={(close) => (
        <>
          <Button variant="outline" onPress={close}>
            Cancel
          </Button>
          <Button
            onPress={() => {
              toasts.add({ title: 'Shelf renamed', tone: 'success' });
              close();
            }}
          >
            Save
          </Button>
        </>
      )}
    >
      <TextField label="Name" />
    </Dialog>
  </DialogTrigger>
  <ToastRegion queue={toasts} />
</UiProvider>;
```

The date pickers are also on an entry of their own. An app that imports them from it, in a lazy page, keeps the calendar out of its first load:

```tsx
import { DateRangePicker, todayInIndia } from '@beautinique/frontend-components/date-picker';

<DateRangePicker label="Valid" minValue={todayInIndia()} value={validity} onChange={setValidity} />;
```

## API

Every component takes a `className`, whose classes win over its own (`cn`). Every field takes a `label` that is always shown, a `description`, and an `errorMessage` that makes it invalid.

- **App:** `UiProvider` (`motion`, `navigate?`, `useHref?`): the motion of the app's family, and links that move inside the app. Motion's features come in a chunk of their own: refused, it is asked for again, and while it is late (`<html data-motion-late>`) everything is shown without its way in; `useMotionPreset()`, and `useReducedMotionWish()` for the system's setting or `<html data-motion="reduce">`.
- **Actions:** `Button` (`variant`, `size`, `fullWidth`, `startIcon`, `endIcon`, `isPending`: a spinner and no second press, with the focus kept), `IconButton` (`label`, `icon`), `Link`, and their classes `buttonStyles` and `linkStyles`.
- **Text fields:** `TextField`, `TextArea` (its count of `maxLength`), `PasswordField` (`purpose`: `current` or `new`), `CodeInput` (`length`, `onComplete`), `Field` for a control of your own, `FieldRow` for fields side by side, `fieldStyles`.
- **Choices:** `Checkbox`, `RadioGroup` with `Radio` (`look`: `list` or `cards`), `Select` (one, or `selectionMode="multiple"`), `ComboBox` (`onSearch` for a search on the server), `HierarchySelect` (a tree; `selectable`: `leaf` or `any`), `ColorPicker` (`#RRGGBB`).
- **Files:** `FileUpload` (`types` with their sizes, `files` with the state of each, `maxFiles`, `disabledReason`, `isReadOnly`): it says and checks the type and the size, and tells the page what was chosen, stopped, tried again or removed; it sends nothing itself. `formatFileSize(bytes)`.
- **Dates:** `DatePicker` (`YYYY-MM-DD`, or an ISO instant `withTime`) and `DateRangePicker` (`{ start, end }`), with `minValue`, `maxValue` and `isDateUnavailable`, in India's time; `todayInIndia()`, `INDIA_TIME_ZONE`. The entry `./date-picker` has these alone.
- **Overlays:** `Dialog` (`title`, `footer`, `size`, `role`, and `focusAfter` for when the button that opened it goes with the change), `Sheet` (`side`), `Popover`, `Menu` with `MenuItem`, `MenuSection` and `MenuSeparator`, `Tooltip`; opened by `DialogTrigger`, `MenuTrigger`, `SubmenuTrigger` and `TooltipTrigger`, or a dialog and a sheet by `isOpen`.
- **Messages:** `createToastQueue()` with `ToastRegion` and `useToasts` (a toast with an action, or an error, stays until it is closed; `toastTimeout`, `DEFAULT_TOAST_TIMEOUT`), `Alert` (`live` when it follows something the person did), `ProgressBar`, `Skeleton`, `Spinner`, `Badge`, `Divider`.
- **Theme:** `ThemeButton`, and `ThemeToggle` with a tooltip; `useThemeChoice()`, `readThemeChoice()`, `setThemeChoice()`, `systemTheme()`, `THEME_CHOICES`, `THEME_STORAGE_KEY`.
- **Classes:** `cn` joins classes and `tv` makes variants, both with the design system's names, so the later of two that conflict wins; `MERGE_CONFIG`.

Each comes with the type of its props.

## Development

- `npm test -w @beautinique/frontend-components`: the unit tests with coverage.
- `npm run test:browser -w @beautinique/frontend-components`: the playground in Chromium (port 4314), with axe in all four themes.
- `npm run playground -w @beautinique/frontend-components`: the playground (port 5176).

## Visibility

Really: **public**. It is a set of base components; it holds no secret and decides nothing (the apps' routes and the server do). Every package is published publicly (D-445); this is only to understand it.

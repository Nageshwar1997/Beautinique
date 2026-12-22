// Component test helpers (docs/RULES.md §4). The playground shell is at `./playground` and the
// real browser check at `./browser`, so a component test never loads Playwright.
export { renderUi, type RenderUiResult } from './render.tsx';
export { expectDialogHeld, heldReply, type HeldDialog, type HeldReply } from './held.ts';

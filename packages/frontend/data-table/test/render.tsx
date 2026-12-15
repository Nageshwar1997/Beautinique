import { UiProvider } from '@beautinique/frontend-components';
import { renderUi, type RenderUiResult } from '@beautinique/frontend-test-utils';
import type { ReactElement } from 'react';

/** Renders inside `UiProvider` with the staff motion, as a staff app does. */
export function renderWithUi(ui: ReactElement): RenderUiResult {
  return renderUi(<UiProvider motion="staff">{ui}</UiProvider>);
}

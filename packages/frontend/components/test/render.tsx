import { renderUi, type RenderUiResult } from '@beautinique/frontend-test-utils';
import type { MotionFamily } from '@beautinique/frontend-styles';
import type { ReactElement } from 'react';

import { UiProvider, type UiProviderProps } from '../src/provider.tsx';

/** Renders inside `UiProvider`, as an app does. */
export function renderWithUi(
  ui: ReactElement,
  options: { motion?: MotionFamily; navigate?: UiProviderProps['navigate'] } = {},
): RenderUiResult {
  const { motion = 'staff', navigate } = options;
  return renderUi(
    <UiProvider motion={motion} {...(navigate ? { navigate } : {})}>
      {ui}
    </UiProvider>,
  );
}

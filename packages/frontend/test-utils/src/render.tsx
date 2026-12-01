import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import { userEvent, type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';

export interface RenderUiResult extends RenderResult {
  /** A `user-event` session, set up before the render as Testing Library advises. */
  user: UserEvent;
}

/** Renders a component for a test, with a user who clicks and types like a person. */
export function renderUi(ui: ReactElement, options?: RenderOptions): RenderUiResult {
  const user = userEvent.setup();
  return { user, ...render(ui, options) };
}

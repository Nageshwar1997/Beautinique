import { TextField } from '@beautinique/frontend-components';
import { waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it } from 'vitest';

import { LIST_SHORTCUTS, ListShortcuts } from '../src/shortcuts.tsx';
import { renderWithUi } from './render.tsx';

function Page({ withSearch = true }: { withSearch?: boolean }) {
  const search = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button">Somewhere else</button>
      {withSearch ? <TextField label="Search" inputRef={search} /> : null}
      <TextField label="Note" />
      <ListShortcuts {...(withSearch ? { searchRef: search } : {})} />
    </>
  );
}

describe('ListShortcuts (DS-5.6)', () => {
  it('moves the focus to the search with /, and keeps the / out of it', async () => {
    const { getByRole, user } = renderWithUi(<Page />);
    await user.click(getByRole('button', { name: 'Somewhere else' }));
    await user.keyboard('/');
    const search = getByRole('textbox', { name: 'Search' });
    expect(search).toHaveFocus();
    expect(search).toHaveValue('');
  });

  it('shows the list of keys with ?, and Esc closes it', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(<Page />);
    await user.click(getByRole('button', { name: 'Somewhere else' }));
    await user.keyboard('?');
    const dialog = getByRole('dialog', { name: 'Keyboard shortcuts' });
    for (const shortcut of LIST_SHORTCUTS) expect(dialog).toHaveTextContent(shortcut.label);
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
  });

  it('never fires while the person types in a field', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(<Page />);
    const note = getByRole('textbox', { name: 'Note' });
    await user.type(note, 'a/b?');
    expect(note).toHaveValue('a/b?');
    expect(note).toHaveFocus();
    expect(queryByRole('dialog')).toBeNull();
  });

  it('leaves / alone on a page with no search, and a key with Ctrl', async () => {
    const { getByRole, queryByRole, user } = renderWithUi(<Page withSearch={false} />);
    const elsewhere = getByRole('button', { name: 'Somewhere else' });
    await user.click(elsewhere);
    await user.keyboard('/');
    expect(elsewhere).toHaveFocus();
    await user.keyboard('{Control>}?{/Control}');
    expect(queryByRole('dialog')).toBeNull();
  });
});

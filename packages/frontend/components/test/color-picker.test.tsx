import { act, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ColorPicker } from '../src/color-picker.tsx';
import { renderWithUi } from './render.tsx';

describe('ColorPicker', () => {
  it('takes a typed hex when the box loses the focus', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderWithUi(
      <ColorPicker label="Shade colour" onChange={onChange} description="As on the pack" />,
    );
    const hex = getByRole('textbox', { name: 'Shade colour' });
    expect(hex).toHaveAccessibleDescription('As on the pack');
    expect(getByRole('button', { name: 'Open the colour picker' }).firstElementChild).toHaveClass(
      'bg-[repeating-linear-gradient(45deg,var(--color-surface-muted)_0_4px,transparent_4px_8px)]',
    );
    await user.type(hex, '#8b1e3f');
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith('#8B1E3F');
    await user.clear(hex);
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('opens the picker: a swatch, the hue slider and the area all choose a colour', async () => {
    function Controlled() {
      const [hex, setHex] = useState<string | null>('#D6336C');
      return (
        <>
          <ColorPicker
            label="Shade colour"
            value={hex}
            onChange={setHex}
            swatches={['#8B1E3F', '#C2185B']}
          />
          <output>{hex}</output>
          <button
            type="button"
            onClick={() => {
              setHex('#808080');
            }}
          >
            Grey
          </button>
        </>
      );
    }
    const { getByRole, findByRole, getAllByRole, queryByRole, user } = renderWithUi(<Controlled />);
    await user.click(getByRole('button', { name: 'Open the colour picker' }));
    const dialog = await findByRole('dialog', { name: 'Colour picker' });
    expect(dialog.closest('[data-trigger="DialogTrigger"]')).toHaveClass('backdrop-blur-md');
    await user.click(getAllByRole('option')[0] as HTMLElement);
    expect(getByRole('status', { hidden: true })).toHaveTextContent('#8B1E3F');
    const hue = getByRole('slider', { name: 'Hue' });
    act(() => {
      hue.focus();
    });
    await user.keyboard('{ArrowRight}');
    expect(getByRole('status', { hidden: true })).not.toHaveTextContent('#8B1E3F');
    act(() => {
      getAllByRole('slider', { name: /Color picker/ })[0]?.focus();
    });
    await user.keyboard('{ArrowUp}');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
    await user.click(getByRole('button', { name: 'Grey' }));
    expect(getByRole('textbox', { name: 'Shade colour' })).toHaveValue('#808080');
  });

  it('is invalid with an error, and can be off', () => {
    const { getByRole, getByText } = renderWithUi(
      <ColorPicker
        label="Shade colour"
        defaultValue="#C2185B"
        errorMessage="Use a darker shade"
        isDisabled
      />,
    );
    expect(getByText('Use a darker shade')).toBeInTheDocument();
    expect(getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    expect(getByRole('button', { name: 'Open the colour picker' })).toBeDisabled();
  });
});

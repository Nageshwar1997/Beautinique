import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import * as testUtils from '../src/index.ts';
import { renderUi } from '../src/index.ts';

function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      onClick={() => {
        setCount(count + 1);
      }}
    >
      Clicked {count} times
    </button>
  );
}

describe('renderUi', () => {
  it('renders the component and gives a user who clicks', async () => {
    const { user } = renderUi(<Counter />);
    await user.click(screen.getByRole('button', { name: 'Clicked 0 times' }));
    expect(screen.getByRole('button')).toHaveTextContent('Clicked 1 times');
  });

  it('passes the render options on', () => {
    const container = document.body.appendChild(document.createElement('section'));
    renderUi(<p>Inside</p>, { container });
    expect(container).toContainHTML('<p>Inside</p>');
  });

  it('empties the document after every test (vitest-setup)', () => {
    expect(document.body).toBeEmptyDOMElement();
  });
});

describe('the package entry', () => {
  it('has only the component test helpers, no browser or playground code', () => {
    expect(Object.keys(testUtils).sort()).toEqual(['expectDialogHeld', 'heldReply', 'renderUi']);
  });
});

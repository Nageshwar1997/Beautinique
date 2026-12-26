import { fireEvent, waitFor } from '@testing-library/react';
import { useLayoutEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ComboBox, Select, type PickerOption } from '../src/select.tsx';
import { renderWithUi } from './render.tsx';

const SKIN: PickerOption[] = [
  { value: 'dry', label: 'Dry' },
  { value: 'oily', label: 'Oily', description: 'Shiny by noon' },
  { value: 'mixed', label: 'Combination' },
  { value: 'none', label: 'Not sure', isDisabled: true },
];

describe('Select', () => {
  it('opens its list, chooses one and shows it, with a tick on the chosen row', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <Select label="Skin type" options={SKIN} onChange={onChange} description="For your shades" />,
    );
    const trigger = getByRole('button', { name: /Skin type/ });
    expect(trigger).toHaveTextContent('Select an option');
    await user.click(trigger);
    const list = await findByRole('listbox');
    expect(list.closest('.backdrop-blur-md')).toHaveClass('bg-surface/95');
    expect(getByRole('option', { name: /Not sure/ })).toHaveAttribute('aria-disabled', 'true');
    await user.click(getByRole('option', { name: /Oily/ }));
    expect(onChange).toHaveBeenLastCalledWith('oily');
    expect(trigger).toHaveTextContent('Oily');
  });

  it('shows a controlled value, and the clear button empties it', async () => {
    function Controlled() {
      const [skin, setSkin] = useState<string | null>('dry');
      return (
        <Select label="Skin type" options={SKIN} value={skin} onChange={setSkin} isClearable />
      );
    }
    const { getByRole, queryByRole, user } = renderWithUi(<Controlled />);
    expect(getByRole('button', { name: /Skin type/ })).toHaveTextContent('Dry');
    await user.click(getByRole('button', { name: 'Clear the choice' }));
    expect(getByRole('button', { name: /Skin type/ })).toHaveTextContent('Select an option');
    expect(queryByRole('button', { name: 'Clear the choice' })).toBeNull();
    // The clear button went: the focus is on the Select's own button, not dropped on the page.
    expect(getByRole('button', { name: /Skin type/ })).toHaveFocus();
  });

  it('takes several choices, each row with its box, and keeps the list open', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <Select
        label="Concerns"
        selectionMode="multiple"
        options={SKIN}
        defaultValue={['dry']}
        onChange={onChange}
      />,
    );
    await user.click(getByRole('button', { name: /Concerns/ }));
    await findByRole('listbox');
    await user.click(getByRole('option', { name: /Oily/ }));
    expect(onChange).toHaveBeenLastCalledWith(['dry', 'oily']);
    expect(getByRole('listbox')).toBeInTheDocument();
    expect(getByRole('option', { name: /Oily/ }).querySelector('.bg-brand')).not.toBeNull();
  });

  it('is invalid with an error', () => {
    const { getByRole, getByText } = renderWithUi(
      <Select label="Shade" options={SKIN} errorMessage="Choose a shade" />,
    );
    expect(getByText('Choose a shade')).toBeInTheDocument();
    expect(getByRole('button', { name: /Shade/ }).closest('[data-invalid]')).not.toBeNull();
  });
});

describe('ComboBox', () => {
  const STATES: PickerOption[] = [
    { value: 'MH', label: 'Maharashtra' },
    { value: 'KA', label: 'Karnataka' },
    { value: 'KL', label: 'Kerala' },
  ];

  it('filters the options as the person types and chooses one', async () => {
    const onChange = vi.fn();
    const { getByRole, findAllByRole, user } = renderWithUi(
      <ComboBox label="State" options={STATES} onChange={onChange} placeholder="Search states" />,
    );
    const input = getByRole('combobox', { name: 'State' });
    await user.type(input, 'ker');
    const options = await findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Kerala']);
    await user.click(options[0] as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith('KL');
    expect(input).toHaveValue('Kerala');
  });

  it('keeps the chosen option named when the next server results do not have it', async () => {
    function Brands() {
      const [results, setResults] = useState<PickerOption[]>([
        { value: 'b1', label: 'Lakme' },
        { value: 'b2', label: 'Lotus' },
      ]);
      const [brand, setBrand] = useState<string | null>(null);
      return (
        <ComboBox
          label="Brand"
          options={results}
          value={brand}
          onChange={setBrand}
          onSearch={(text) => {
            setResults(text === 'ma' ? [{ value: 'b3', label: 'Maybelline' }] : results);
          }}
        />
      );
    }
    const { getByRole, findByRole, user } = renderWithUi(<Brands />);
    const box = getByRole('combobox');
    await user.click(getByRole('button'));
    await user.click(await findByRole('option', { name: 'Lakme' }));
    expect(box).toHaveValue('Lakme');
    // Typed over (an emptied box is no choice, as react-aria has it).
    await user.tripleClick(box);
    await user.keyboard('ma');
    expect(await findByRole('option', { name: 'Maybelline' })).toBeInTheDocument();
    await user.tab();
    expect(box).toHaveValue('Lakme');
  });

  it('asks the server and shows its answer as it is, with a spinner while it looks', async () => {
    const onSearch = vi.fn();
    const { getByRole, findByText, user, rerender } = renderWithUi(
      <ComboBox label="Brand" options={[]} onSearch={onSearch} isLoading />,
    );
    await user.click(getByRole('button'));
    expect(await findByText('Searching')).toBeInTheDocument();
    await user.type(getByRole('combobox'), 'la');
    expect(onSearch).toHaveBeenLastCalledWith('la');
    rerender(
      <ComboBox
        label="Brand"
        options={[{ value: 'b1', label: 'Lakme' }]}
        onSearch={onSearch}
        value="b1"
        errorMessage="Pick a brand you sell"
      />,
    );
    expect(getByRole('combobox')).toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps its options while it leaves, when the page scrolls under it', async () => {
    let empty = 0;
    // Counts every render of an empty list, however short.
    const Empty = () => {
      useLayoutEffect(() => {
        empty += 1;
      });
      return 'No matches';
    };
    const { getByRole, findByRole, user } = renderWithUi(
      <ComboBox label="State" options={STATES} emptyText={(<Empty />) as unknown as string} />,
    );
    const box = getByRole('combobox');
    await user.type(box, 'mah');
    expect(await findByRole('option', { name: 'Maharashtra' })).toBeInTheDocument();
    fireEvent.scroll(document.body);
    await waitFor(() => {
      expect(box).toHaveAttribute('aria-expanded', 'false');
    });
    expect(empty).toBe(0);
    // What was typed stays, to go on from.
    expect(box).toHaveValue('mah');
  });

  it('lets a press beside its open list take the focus, which closes the list', async () => {
    const { getByRole, findByRole, queryByRole, user } = renderWithUi(
      <ComboBox label="State" options={STATES} />,
    );
    await user.type(getByRole('combobox'), 'ker');
    await findByRole('listbox');
    await user.click(document.body);
    await waitFor(() => {
      expect(queryByRole('listbox')).toBeNull();
    });
  });

  it('says when nothing matches', async () => {
    const { getByRole, findByText, user } = renderWithUi(
      <ComboBox label="State" options={STATES} defaultValue="MH" emptyText="No such state" />,
    );
    const input = getByRole('combobox');
    expect(input).toHaveValue('Maharashtra');
    await user.clear(input);
    await user.type(input, 'zz');
    expect(await findByText('No such state')).toBeInTheDocument();
  });
});

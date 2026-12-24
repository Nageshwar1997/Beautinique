import { waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { HierarchySelect } from '../src/hierarchy-select.tsx';
import {
  branchValues,
  chosenBelow,
  filterTree,
  indexTree,
  withoutCovered,
  type HierarchyOption,
} from '../src/hierarchy-tree.ts';
import { renderWithUi } from './render.tsx';

const CATEGORIES: HierarchyOption[] = [
  {
    value: 'makeup',
    label: 'Makeup',
    children: [
      {
        value: 'lips',
        label: 'Lips',
        children: [
          { value: 'lipstick', label: 'Lipstick' },
          { value: 'gloss', label: 'Lip gloss' },
        ],
      },
      { value: 'eyes', label: 'Eyes', children: [{ value: 'kajal', label: 'Kajal' }] },
    ],
  },
  { value: 'skin', label: 'Skin care', children: [] },
  { value: 'old', label: 'Old stock', isDisabled: true },
];

describe('the tree helpers', () => {
  it('index, search, count and tidy a tree', () => {
    const index = indexTree(CATEGORIES);
    expect(index.get('gloss')?.path).toEqual(['Makeup', 'Lips', 'Lip gloss']);
    expect(index.get('gloss')?.ancestors).toEqual(['makeup', 'lips']);
    expect(branchValues(CATEGORIES)).toEqual(['makeup', 'lips', 'eyes']);
    const { tree, matches } = filterTree(CATEGORIES, ' LIP ');
    expect(matches).toBe(3);
    expect(tree.map((option) => option.value)).toEqual(['makeup']);
    expect(filterTree(CATEGORIES, '').tree).toBe(CATEGORIES);
    expect(filterTree(CATEGORIES, 'zz').tree).toEqual([]);
    expect(withoutCovered(['gloss', 'lips', 'kajal'], index)).toEqual(['lips', 'kajal']);
    expect([...chosenBelow(['gloss', 'kajal', 'unknown'], index)]).toEqual([
      ['makeup', 2],
      ['lips', 1],
      ['eyes', 1],
    ]);
  });

  it('stay quick on a big tree (CR-40)', () => {
    const big: HierarchyOption[] = Array.from({ length: 100 }, (_, a) => ({
      value: `a${String(a)}`,
      label: `Area ${String(a)}`,
      children: Array.from({ length: 100 }, (_, b) => ({
        value: `a${String(a)}-${String(b)}`,
        label: `Place ${String(b)}`,
      })),
    }));
    const started = performance.now();
    const index = indexTree(big);
    const chosen = [...index.keys()].filter((value) => value.endsWith('-7'));
    expect(chosenBelow(chosen, index).get('a3')).toBe(1);
    expect(withoutCovered(chosen, index)).toHaveLength(100);
    expect(filterTree(big, 'place 9').matches).toBe(1100);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('HierarchySelect', () => {
  it('opens its branches and chooses a leaf, showing the path', async () => {
    const onChange = vi.fn();
    const onBlur = vi.fn();
    const { getByRole, findByRole, queryByRole, user } = renderWithUi(
      <HierarchySelect
        label="Category"
        description="Where shoppers find it"
        options={CATEGORIES}
        onChange={onChange}
        onBlur={onBlur}
        name="category"
      />,
    );
    const trigger = getByRole('button', { name: /Category/ });
    expect(trigger).toHaveAccessibleDescription('Where shoppers find it');
    await user.click(trigger);
    const tree = await findByRole('treegrid');
    expect(tree.closest('[data-open]')).toBeNull();
    expect(trigger.closest('[data-open]')).not.toBeNull();
    // A branch that cannot be chosen opens on a press.
    await user.click(getByRole('row', { name: /Makeup/ }));
    await user.click(getByRole('row', { name: /Lips/ }));
    await user.click(getByRole('row', { name: /Lipstick/ }));
    expect(onChange).toHaveBeenLastCalledWith('lipstick');
    expect(onBlur).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(queryByRole('treegrid')).toBeNull();
    });
    expect(trigger).toHaveTextContent('Makeup › Lips › Lipstick');
    expect(document.querySelector('input[name="category"]')).toHaveValue('lipstick');

    // Opening again shows where the choice is.
    await user.click(trigger);
    expect(await findByRole('row', { name: /Lipstick/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(trigger).toHaveTextContent('Lipstick');
  });

  it('searches, says how many it found, and Enter chooses from the keyboard', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, getByText, queryByRole, user } = renderWithUi(
      <HierarchySelect label="Category" options={CATEGORIES} onChange={onChange} />,
    );
    await user.click(getByRole('button', { name: /Category/ }));
    const search = await findByRole('searchbox', { name: 'Search the options' });
    await user.type(search, 'kaj');
    expect(getByText('1 option found')).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'lip');
    expect(getByText('3 options found')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(getByRole('row', { name: /Makeup/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onChange).not.toHaveBeenCalled();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('gloss');
    await waitFor(() => {
      expect(queryByRole('treegrid')).toBeNull();
    });

    await user.click(getByRole('button', { name: /Category/ }));
    await user.type(await findByRole('searchbox'), 'zzz');
    expect(getByText('No matching options')).toBeInTheDocument();
  });

  it('takes several choices; a chosen branch covers what is under it', async () => {
    function Several() {
      const [areas, setAreas] = useState<string[]>(['kajal']);
      return (
        <HierarchySelect
          label="Areas"
          selectionMode="multiple"
          selectable="any"
          options={CATEGORIES}
          value={areas}
          onChange={setAreas}
          errorMessage={areas.length > 2 ? 'Three at most' : undefined}
        />
      );
    }
    const { getByRole, findByRole, getByText, getAllByText, user } = renderWithUi(<Several />);
    const trigger = getByRole('button', { name: /Areas/ });
    expect(trigger).toHaveTextContent('Kajal');
    await user.click(trigger);
    await findByRole('treegrid');
    // Kajal is under Makeup and under Eyes.
    expect(getAllByText('1 chosen')).toHaveLength(2);
    await user.click(getByRole('row', { name: /Lips/ }));
    expect(trigger).toHaveTextContent('Kajal, Lips');
    // Its arrow opens it: what is under a chosen branch shows ticked and cannot be chosen apart.
    await user.click(within(getByRole('row', { name: /Lips/ })).getByRole('button'));
    const gloss = getByRole('row', { name: 'Lip gloss, included' });
    expect(gloss.querySelector('.opacity-60')).not.toBeNull();
    await user.click(gloss);
    expect(trigger).toHaveTextContent('Kajal, Lips');
    await user.click(getByRole('row', { name: /Skin care/ }));
    expect(getByText('Three at most')).toBeInTheDocument();
    expect(trigger).toHaveAccessibleDescription('Three at most');
    getByRole('row', { name: /Skin care/ }).focus();
    await user.keyboard('{Enter}');
    expect(trigger).toHaveTextContent('Kajal, Lips');
    await user.keyboard('{ArrowUp}{Enter}');
    await user.click(getByRole('button', { name: 'Clear all' }));
    expect(trigger).toHaveTextContent('Select an option');
    await user.click(getByRole('button', { name: 'Done' }));
    expect(trigger.closest('[data-open]')).toBeNull();
  });

  it.each(['leaf', 'any'] as const)(
    'keeps the choice at Ctrl+A in the tree, with a search too (%s)',
    async (selectable) => {
      const onChange = vi.fn();
      const { getByRole, getAllByRole, findByRole, user } = renderWithUi(
        <HierarchySelect
          label="Areas"
          selectionMode="multiple"
          selectable={selectable}
          options={CATEGORIES}
          defaultValue={['kajal']}
          onChange={onChange}
        />,
      );
      await user.click(getByRole('button', { name: /Areas/ }));
      await findByRole('treegrid');
      for (const search of ['', 'gloss']) {
        if (search !== '') await user.type(getByRole('searchbox'), search);
        getAllByRole('row')[0]?.focus();
        expect(getAllByRole('row')[0]).toHaveFocus();
        await user.keyboard('{Control>}a{/Control}');
        expect(onChange).not.toHaveBeenCalled();
      }
      await user.click(getByRole('row', { name: 'Lip gloss' }));
      expect(onChange.mock.calls).toEqual([[['kajal', 'gloss']]]);
    },
  );

  it('starts from a default and can be off', () => {
    const { getByRole, rerender } = renderWithUi(
      <HierarchySelect label="Category" options={CATEGORIES} defaultValue="kajal" isDisabled />,
    );
    expect(getByRole('button', { name: /Category/ })).toBeDisabled();
    expect(getByRole('button', { name: /Category/ })).toHaveTextContent('Makeup › Eyes › Kajal');
    rerender(
      <HierarchySelect
        label="Areas"
        selectionMode="multiple"
        options={CATEGORIES}
        defaultValue={['gloss']}
      />,
    );
    rerender(<HierarchySelect label="Category" options={[]} value={null} />);
    expect(getByRole('button', { name: /Category/ })).toHaveTextContent('Select an option');
  });
});

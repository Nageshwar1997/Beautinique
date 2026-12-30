import { Radio } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { array, boolean, object, strictObject, string, type output } from 'zod';

import {
  CheckboxFormField,
  ColorFormField,
  ComboBoxFormField,
  DateFormField,
  DateRangeFormField,
  Form,
  HierarchyFormField,
  MultiHierarchyFormField,
  MultiSelectFormField,
  RadioGroupFormField,
  SelectFormField,
  SubmitButton,
  TextAreaFormField,
  useZodForm,
} from '../src/index.ts';

const product = strictObject({
  terms: boolean().refine((accepted) => accepted, 'Accept the terms'),
  speed: string('Choose a speed'),
  skin: string('Choose a skin type'),
  concerns: array(string()).min(1, 'Choose a concern'),
  state: string('Choose a state'),
  starts: string('Choose a day'),
  validity: object({ start: string(), end: string() }, 'Choose the dates'),
  shade: string('Choose a colour'),
  category: string('Choose a category'),
  areas: array(string()).min(1, 'Choose an area'),
});

const OPTIONS = [
  { value: 'dry', label: 'Dry' },
  { value: 'oily', label: 'Oily' },
];

const TREE = [
  { value: 'lips', label: 'Lips', children: [{ value: 'lipstick', label: 'Lipstick' }] },
  { value: 'skin', label: 'Skin care' },
];

function ProductForm({ onSubmit }: { onSubmit: (values: output<typeof product>) => void }) {
  const form = useZodForm(product, { defaultValues: { terms: false, concerns: [], areas: [] } });
  const { control } = form;
  return (
    <Form form={form} aria-label="Product" onSubmit={onSubmit}>
      <CheckboxFormField control={control} name="terms">
        I accept the terms
      </CheckboxFormField>
      <RadioGroupFormField control={control} name="speed" label="Delivery">
        <Radio value="standard">Standard</Radio>
        <Radio value="express">Express</Radio>
      </RadioGroupFormField>
      <SelectFormField control={control} name="skin" label="Skin type" options={OPTIONS} />
      <MultiSelectFormField control={control} name="concerns" label="Concerns" options={OPTIONS} />
      <ComboBoxFormField
        control={control}
        name="state"
        label="State"
        options={[{ value: 'KL', label: 'Kerala' }]}
      />
      <DateFormField control={control} name="starts" label="Starts" />
      <DateRangeFormField control={control} name="validity" label="Valid" />
      <ColorFormField control={control} name="shade" label="Shade" />
      <HierarchyFormField control={control} name="category" label="Category" options={TREE} />
      <MultiHierarchyFormField control={control} name="areas" label="Areas" options={TREE} />
      <SubmitButton>Save</SubmitButton>
    </Form>
  );
}

describe('the form controls', () => {
  it('show each error where it belongs and move the focus to the first wrong control', async () => {
    const onSubmit = vi.fn();
    const { getByRole, getByText, user } = renderUi(<ProductForm onSubmit={onSubmit} />);
    await user.click(getByRole('button', { name: 'Save' }));
    for (const message of [
      'Accept the terms',
      'Choose a speed',
      'Choose a skin type',
      'Choose a concern',
      'Choose a state',
      'Choose a day',
      'Choose the dates',
      'Choose a colour',
      'Choose a category',
      'Choose an area',
    ]) {
      expect(getByText(message)).toBeInTheDocument();
    }
    expect(onSubmit).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(getByRole('checkbox', { name: 'I accept the terms' })).toHaveFocus();
    });
  });

  it('check a control when it is left with no choice, not only on submit (DS-6.11)', async () => {
    const { getByRole, findByText, queryByText, user } = renderUi(
      <ProductForm onSubmit={vi.fn()} />,
    );
    const skin = getByRole('button', { name: /Skin type/ });
    await user.click(skin);
    // Its own list has the focus now: the field is not left yet.
    expect(queryByText('Choose a skin type')).toBeNull();
    await user.keyboard('{Escape}');
    // The focus comes back once the list has played its exit, so wait for it.
    await waitFor(() => {
      expect(skin).toHaveFocus();
    });
    expect(queryByText('Choose a skin type')).toBeNull();
    await user.tab();
    expect(await findByText('Choose a skin type')).toBeInTheDocument();
    expect(queryByText('Choose a concern')).toBeNull();
  });

  it('check a typed day when it is left, not at the first digits of its year (DS-6.11)', async () => {
    const schema = strictObject({
      starts: string('Choose a day').refine((day) => day >= '2000', 'Write the year in full'),
    });
    function DayForm() {
      const form = useZodForm(schema, { defaultValues: {} });
      return (
        <Form form={form} aria-label="Day" onSubmit={vi.fn()}>
          <DateFormField control={form.control} name="starts" label="Starts" />
        </Form>
      );
    }
    const { getByRole, findByText, queryByText, user } = renderUi(<DayForm />);
    const [day] = within(getByRole('group', { name: 'Starts' })).getAllByRole('spinbutton');
    if (day === undefined) throw new Error('The field has no parts');
    await user.click(day);
    await user.keyboard('231220');
    expect(getByRole('spinbutton', { name: /year/ })).toHaveTextContent('20');
    await expect(findByText('Write the year in full', {}, { timeout: 300 })).rejects.toThrow();
    // Left with half a year, it is wrong; typed again, it is right as soon as it is whole.
    await user.tab();
    await user.tab();
    expect(await findByText('Write the year in full')).toBeInTheDocument();
    await user.click(day);
    await user.keyboard('23122026');
    await waitFor(() => {
      expect(queryByText('Write the year in full')).toBeNull();
    });
  });

  it('give the form what each control chose', async () => {
    const onSubmit = vi.fn();
    const { getByRole, findByRole, queryByRole, getAllByRole, user } = renderUi(
      <ProductForm onSubmit={onSubmit} />,
    );
    const closed = () =>
      waitFor(() => {
        expect(queryByRole('listbox') ?? queryByRole('treegrid')).toBeNull();
      });
    await user.click(getByRole('checkbox', { name: 'I accept the terms' }));
    await user.click(getByRole('radio', { name: 'Express' }));
    await user.click(getByRole('button', { name: /Skin type/ }));
    await user.click(await findByRole('option', { name: 'Oily' }));
    await closed();
    await user.click(getByRole('button', { name: /Concerns/ }));
    await user.click(await findByRole('option', { name: 'Dry' }));
    await user.keyboard('{Escape}');
    await closed();
    await user.type(getByRole('combobox', { name: 'State' }), 'Ker');
    await user.click(await findByRole('option', { name: 'Kerala' }));
    await closed();
    const [day] = within(getByRole('group', { name: 'Starts' })).getAllByRole('spinbutton');
    await user.click(day as HTMLElement);
    await user.keyboard('11122026');
    const [from] = within(getByRole('group', { name: 'Valid' })).getAllByRole('spinbutton');
    await user.click(from as HTMLElement);
    await user.keyboard('0112202605122026');
    await user.type(getByRole('textbox', { name: 'Shade' }), '#8b1e3f');
    await user.tab();
    await user.click(getByRole('button', { name: /Category/ }));
    await user.click(await findByRole('row', { name: 'Lips' }));
    await user.click(getByRole('row', { name: 'Lipstick' }));
    await closed();
    await user.click(getByRole('button', { name: /Areas/ }));
    await user.click(await findByRole('row', { name: 'Skin care' }));
    await user.click(getByRole('button', { name: 'Done' }));
    await closed();
    expect(getAllByRole('button', { name: /Areas/ })[0]).toHaveTextContent('Skin care');
    await user.click(getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledOnce();
    });
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({
      terms: true,
      speed: 'express',
      skin: 'oily',
      concerns: ['dry'],
      state: 'KL',
      starts: '2026-12-11',
      validity: { start: '2026-12-01', end: '2026-12-05' },
      shade: '#8B1E3F',
      category: 'lipstick',
      areas: ['skin'],
    });
    // It walks every control with the keyboard and the mouse: a few seconds under a busy run.
  }, 15_000);
});

describe('TextAreaFormField', () => {
  const Note = ({ onSubmit }: { onSubmit: (note: string) => void }) => {
    const form = useZodForm(
      strictObject({ note: string().min(1, 'Write a note').max(20, 'Write 20 or fewer') }),
      { defaultValues: { note: '' } },
    );
    return (
      <Form
        form={form}
        aria-label="Note"
        onSubmit={({ note }) => {
          onSubmit(note);
        }}
      >
        <TextAreaFormField control={form.control} name="note" label="Your note" maxLength={20} />
        <SubmitButton>Send</SubmitButton>
      </Form>
    );
  };

  it('says what is wrong with it, has the focus then, and sends more than one line', async () => {
    const onSubmit = vi.fn();
    const { user, getByRole, findByText } = renderUi(<Note onSubmit={onSubmit} />);
    const field = getByRole('textbox', { name: 'Your note' });
    await user.click(getByRole('button', { name: 'Send' }));
    expect(await findByText('Write a note')).toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription(/Write a note/);
    await user.type(field, 'One{Enter}two');
    await user.click(getByRole('button', { name: 'Send' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith('One\ntwo');
    });
  });
});

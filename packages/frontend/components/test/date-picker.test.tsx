import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DatePicker,
  DateRangePicker,
  INDIA_TIME_ZONE,
  todayInIndia,
  type DatePickerProps,
  type DateRange,
} from '../src/date-picker.tsx';
import { renderWithUi } from './render.tsx';

const segments = (group: HTMLElement) =>
  within(group)
    .getAllByRole('spinbutton')
    .map((part) => part.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DatePicker', () => {
  it('shows a date the Indian way and chooses another from the calendar', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <DatePicker
        label="Offer starts"
        description="dd/mm/yyyy"
        defaultValue="2026-12-11"
        onChange={onChange}
      />,
    );
    const group = getByRole('group', { name: 'Offer starts' });
    expect(segments(group)).toEqual(['11', '12', '2026']);
    expect(within(group).getAllByRole('spinbutton')[0]).toHaveAccessibleDescription(/dd\/mm\/yyyy/);
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    expect(grid.closest('[data-trigger="DatePicker"]')).toHaveClass('bg-surface/95');
    const chosen = within(grid).getByRole('button', { name: /11 December 2026/ });
    expect(chosen.className).toContain('bg-brand');
    await user.click(within(grid).getByRole('button', { name: /15 December 2026/ }));
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15');
  });

  it('moves the month with its buttons and selects, sliding the days in', async () => {
    const animate = vi.fn();
    HTMLElement.prototype.animate = animate;
    const { getByRole, findByRole, user } = renderWithUi(
      <DatePicker label="Birthday" defaultValue="2026-12-11" minValue="2020-01-01" />,
    );
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    await user.click(document.querySelector<HTMLElement>('[slot="next"]') as HTMLElement);
    expect(getByRole('combobox', { name: 'Month' })).toHaveValue('1');
    expect(getByRole('combobox', { name: 'Year' })).toHaveValue('2027');
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]?.[0]).toEqual([
      { opacity: 0, transform: 'translateX(12px)' },
      { opacity: 1, transform: 'none' },
    ]);
    await user.selectOptions(getByRole('combobox', { name: 'Year' }), '2021');
    await user.selectOptions(getByRole('combobox', { name: 'Month' }), '3');
    expect(grid).toHaveAccessibleName(/March 2021/);
    // Back to 2021 slides in from the start; on to March, from the end.
    expect(animate.mock.calls[1]?.[0]).toEqual([
      { opacity: 0, transform: 'translateX(-12px)' },
      { opacity: 1, transform: 'none' },
    ]);
    expect(animate.mock.calls.at(-1)?.[0]).toEqual([
      { opacity: 0, transform: 'translateX(12px)' },
      { opacity: 1, transform: 'none' },
    ]);
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  it('says in its own words what is wrong with a day', () => {
    const { getByText, rerender } = renderWithUi(
      <DatePicker label="Delivery" value="2026-12-11" minValue="2027-01-01" />,
    );
    expect(getByText('Choose 1 Jan 2027 or later.')).toBeInTheDocument();
    rerender(<DatePicker label="Delivery" value="2026-12-11" maxValue="2026-12-01" />);
    expect(getByText('Choose 1 Dec 2026 or earlier.')).toBeInTheDocument();
    rerender(
      <DatePicker
        label="Delivery"
        value="2026-12-13"
        isDateUnavailable={(day) => day.endsWith('13')}
      />,
    );
    expect(getByText('This date is not available.')).toBeInTheDocument();
    rerender(<DatePicker label="Delivery" value={null} errorMessage="Choose a day" />);
    expect(getByText('Choose a day')).toBeInTheDocument();
  });

  it('takes a time in India time and gives an instant', async () => {
    const onChange = vi.fn();
    const { getByRole, getByText, user } = renderWithUi(
      <DatePicker
        label="Goes live"
        withTime
        defaultValue="2026-10-30T04:30:00.000Z"
        maxValue="2026-12-31"
        onChange={onChange}
      />,
    );
    const group = getByRole('group', { name: 'Goes live' });
    expect(segments(group)).toContain('10');
    expect(getByText('IST')).toBeInTheDocument();
    const hour = within(group).getByRole('spinbutton', { name: /hour/i });
    await user.click(hour);
    await user.keyboard('{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith('2026-10-30T05:30:00.000Z');
    expect(INDIA_TIME_ZONE).toBe('Asia/Kolkata');
    expect(todayInIndia()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('chooses the time under the calendar, which stays open until Done', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, queryByRole, user } = renderWithUi(
      <DatePicker
        label="Goes live"
        withTime
        defaultValue="2026-12-10T04:30:00.000Z"
        onChange={onChange}
      />,
    );
    const opener = getByRole('button', { name: /Calendar/ });
    await user.click(opener);
    const grid = await findByRole('grid');
    const time = getByRole('group', { name: 'Time' });
    const hour = within(time).getByRole('combobox', { name: 'Hour' });
    const minute = within(time).getByRole('combobox', { name: 'Minute' });
    const half = within(time).getByRole('combobox', { name: 'am or pm' });
    expect([hour, minute, half].map((one) => (one as HTMLSelectElement).value)).toEqual([
      '10',
      '0',
      'am',
    ]);
    await user.click(within(grid).getByRole('button', { name: /15 December 2026/ }));
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15T04:30:00.000Z');
    expect(queryByRole('grid')).not.toBeNull();
    await user.selectOptions(hour, '4');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-14T22:30:00.000Z');
    await user.selectOptions(half, 'pm');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15T10:30:00.000Z');
    await user.selectOptions(minute, '45');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15T11:15:00.000Z');
    await user.selectOptions(hour, '12');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15T07:15:00.000Z');
    await user.selectOptions(half, 'am');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-14T19:15:00.000Z');
    await user.click(getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(queryByRole('grid')).toBeNull();
    });
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
  });

  it('keeps a time chosen before the day, from midnight', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <DatePicker label="Goes live" withTime onChange={onChange} />,
    );
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    const time = getByRole('group', { name: 'Time' });
    expect(within(time).getByRole('combobox', { name: 'Hour' })).toHaveValue('12');
    await user.selectOptions(within(time).getByRole('combobox', { name: 'Hour' }), '9');
    await user.selectOptions(within(time).getByRole('combobox', { name: 'Minute' }), '30');
    expect(onChange).not.toHaveBeenCalled();
    const first = within(grid)
      .getAllByRole('button')
      .find((day) => day.textContent === '1');
    await user.click(first as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(expect.stringMatching(/T04:00:00\.000Z$/));
  });

  it('types text that comes in one go one character at a time (a keyboard suggestion)', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderWithUi(<DatePicker label="Birthday" onChange={onChange} />);
    const day = within(getByRole('group', { name: 'Birthday' })).getAllByRole('spinbutton')[0];
    await user.click(day as HTMLElement);
    const whole = new InputEvent('beforeinput', {
      inputType: 'insertText',
      data: '11122026',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      day?.dispatchEvent(whole);
    });
    expect(whole.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith('2026-12-11');
    // One character and a composition go on as they are.
    const one = new InputEvent('beforeinput', {
      inputType: 'insertText',
      data: '1',
      bubbles: true,
    });
    const composing = new InputEvent('beforeinput', {
      inputType: 'insertCompositionText',
      data: '12',
      bubbles: true,
    });
    const deleting = new InputEvent('beforeinput', {
      inputType: 'deleteContentBackward',
      bubbles: true,
    });
    act(() => {
      day?.dispatchEvent(one);
      day?.dispatchEvent(composing);
      day?.dispatchEvent(deleting);
    });
    expect(composing.defaultPrevented).toBe(false);
  });

  it('opens as a sheet from the bottom on a phone', async () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('max-width'),
        media: query,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      })),
    );
    const { getByRole, findByRole, user, unmount } = renderWithUi(
      <DatePicker label="Birthday" defaultValue="2026-12-11" />,
    );
    await user.click(getByRole('button', { name: /Calendar/ }));
    const sheet = await findByRole('dialog');
    expect(within(sheet).getByRole('heading', { name: 'Birthday' })).toBeInTheDocument();
    expect(within(sheet).getByRole('grid')).toBeInTheDocument();
    unmount();
    expect(listeners.size).toBe(0);
  });
});

/** A form's date: the form keeps what the field gives, and shows it back. */
function FormDate({
  onChange,
  ...props
}: Omit<DatePickerProps, 'label'> & { onChange: (value: string | null) => void }) {
  const [value, setValue] = useState<string | null>(props.defaultValue ?? null);
  return (
    <>
      <DatePicker
        {...props}
        label="Day"
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
      <button
        type="button"
        onClick={() => {
          setValue(props.defaultValue ?? null);
        }}
      >
        Reset
      </button>
      <output>{value ?? 'no day'}</output>
    </>
  );
}

const part = (index: number) => screen.getAllByRole('spinbutton')[index] as HTMLElement;
const shown = () => segments(screen.getAllByRole('group')[0] as HTMLElement);

describe('A day with a missing part', () => {
  it('is no day, and the other parts stay; the same day typed again is that day', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderWithUi(
      <FormDate defaultValue="2026-12-05" onChange={onChange} />,
    );
    await user.click(part(0));
    await user.keyboard('{Backspace}');
    expect(shown()).toEqual(['dd', '12', '2026']);
    expect(onChange.mock.calls).toEqual([[null]]);
    expect(getByRole('status')).toHaveTextContent('no day');
    // Left as it is, it stays so.
    await user.click(getByRole('status'));
    expect(shown()).toEqual(['dd', '12', '2026']);
    await user.click(part(0));
    await user.keyboard('05');
    expect(shown()).toEqual(['05', '12', '2026']);
    expect(onChange.mock.calls).toEqual([[null], ['2026-12-05']]);
    await user.click(part(0));
    await user.keyboard('{Backspace}');
    await user.keyboard('07');
    expect(onChange.mock.calls.slice(2)).toEqual([[null], ['2026-12-07']]);
    expect(shown()).toEqual(['07', '12', '2026']);
  });

  it('is no day without a form around it, and sends none with a native form', async () => {
    const onChange = vi.fn();
    const { container, user } = renderWithUi(
      <form>
        <DatePicker label="Day" name="day" defaultValue="2026-12-05" onChange={onChange} />
      </form>,
    );
    const sent = () => new FormData(container.querySelector('form') as HTMLFormElement).get('day');
    expect(sent()).toBe('2026-12-05');
    await user.click(part(1));
    await user.keyboard('{Backspace}{Backspace}');
    expect(shown()).toEqual(['05', 'mm', '2026']);
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(sent()).toBe('');
    // Every part taken out: an empty field, as before.
    await user.click(part(0));
    await user.keyboard('{Backspace}');
    await user.click(part(2));
    await user.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}');
    expect(shown()).toEqual(['dd', 'mm', 'yyyy']);
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('takes the day the form gives back, even the same one', async () => {
    const { getByRole, user } = renderWithUi(
      <FormDate defaultValue="2026-12-05" onChange={() => undefined} />,
    );
    await user.click(part(0));
    await user.keyboard('{Backspace}');
    expect(shown()).toEqual(['dd', '12', '2026']);
    await user.click(getByRole('button', { name: 'Reset' }));
    expect(shown()).toEqual(['05', '12', '2026']);
  });

  it('takes a day from the calendar, and shows no error of the day that is gone', async () => {
    const onChange = vi.fn();
    const { getByRole, getByText, findByRole, queryByText, user } = renderWithUi(
      <FormDate defaultValue="2026-12-05" minValue="2026-12-11" onChange={onChange} />,
    );
    expect(getByText('Choose 11 Dec 2026 or later.')).toBeInTheDocument();
    await user.click(part(0));
    await user.keyboard('{Backspace}');
    expect(queryByText('Choose 11 Dec 2026 or later.')).toBeNull();
    expect(getByRole('group', { name: 'Day' })).not.toHaveAttribute('data-invalid');
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    await user.click(within(grid).getByRole('button', { name: /15 December 2026/ }));
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15');
    await waitFor(() => {
      expect(shown()).toEqual(['15', '12', '2026']);
    });
  });

  it('waits for the field to be left when the parts make no real day', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderWithUi(
      <FormDate defaultValue="2027-02-05" onChange={onChange} />,
    );
    await user.click(part(0));
    await user.keyboard('{Backspace}');
    // "3" is a day of its own; "31" is none in February, and not the day before it either.
    await user.keyboard('31');
    expect(shown()).toEqual(['31', '02', '2027']);
    expect(onChange.mock.calls).toEqual([[null], ['2027-02-03']]);
    await user.click(getByRole('button', { name: 'Reset' }));
    expect(onChange).toHaveBeenLastCalledWith('2027-02-28');
  });

  it('is no instant with a part of the time missing', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderWithUi(
      <FormDate withTime defaultValue="2026-12-10T04:30:00.000Z" onChange={onChange} />,
    );
    const minute = getByRole('spinbutton', { name: /minute/i });
    await user.click(minute);
    // "00" goes at once.
    await user.keyboard('{Backspace}');
    expect(onChange.mock.calls).toEqual([[null]]);
    // 10:00 in India again.
    await user.keyboard('00');
    expect(onChange.mock.calls).toEqual([[null], ['2026-12-10T04:30:00.000Z']]);
  });

  it('is no range with a part of either end missing, until both are whole', async () => {
    const onChange = vi.fn();
    function FormRange() {
      const [range, setRange] = useState<DateRange | null>({
        start: '2026-12-05',
        end: '2026-12-09',
      });
      return (
        <DateRangePicker
          label="Valid"
          startName="from"
          endName="to"
          value={range}
          onChange={(next) => {
            setRange(next);
            onChange(next);
          }}
        />
      );
    }
    const { user } = renderWithUi(
      <form>
        <FormRange />
      </form>,
    );
    await user.click(part(3));
    await user.keyboard('{Backspace}');
    expect(shown()).toEqual(['05', '12', '2026', 'dd', '12', '2026']);
    expect(onChange.mock.calls).toEqual([[null]]);
    const form = new FormData(document.querySelector('form') as HTMLFormElement);
    expect([form.get('from'), form.get('to')]).toEqual(['', '']);
    // The other end changes: still no range.
    await user.click(part(0));
    await user.keyboard('06');
    expect(shown()).toEqual(['06', '12', '2026', 'dd', '12', '2026']);
    expect(onChange.mock.calls.every(([range]) => range === null)).toBe(true);
    await user.click(part(3));
    await user.keyboard('09');
    expect(onChange).toHaveBeenLastCalledWith({ start: '2026-12-06', end: '2026-12-09' });
    expect(shown()).toEqual(['06', '12', '2026', '09', '12', '2026']);
  });
});

describe('DateRangePicker', () => {
  it('chooses a range with two presses, the days between tinted', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <DateRangePicker
        label="Valid"
        defaultValue={{ start: '2026-12-10', end: '2026-12-12' }}
        onChange={onChange}
      />,
    );
    const group = getByRole('group', { name: 'Valid' });
    expect(segments(group)).toEqual(['10', '12', '2026', '12', '12', '2026']);
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    const middle = within(grid).getByRole('button', { name: /11 December 2026/ });
    expect(middle.className).toContain('bg-brand-subtle');
    expect(within(grid).getByRole('button', { name: /10 December 2026/ }).className).toContain(
      'rounded-s-full',
    );
    await user.click(within(grid).getByRole('button', { name: /14 December 2026/ }));
    await user.click(within(grid).getByRole('button', { name: /18 December 2026/ }));
    expect(onChange).toHaveBeenLastCalledWith({ start: '2026-12-14', end: '2026-12-18' });
  });

  it('keeps the first day over a press on the month select, so a range can span months', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <DateRangePicker
        label="Valid"
        defaultValue={{ start: '2026-11-10', end: '2026-11-12' }}
        onChange={onChange}
      />,
    );
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    await user.click(within(grid).getByRole('button', { name: /25 November 2026/ }));
    const month = getByRole('combobox', { name: 'Month' });
    await user.click(month);
    expect(onChange).not.toHaveBeenCalled();
    await user.selectOptions(month, '12');
    await user.click(within(getByRole('grid')).getByRole('button', { name: /\b3 December 2026/ }));
    expect(onChange.mock.calls).toEqual([[{ start: '2026-11-25', end: '2026-12-03' }]]);
  });

  it('keeps the first day over a time chosen before the last one', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <DateRangePicker
        label="Valid"
        withTime
        defaultValue={{ start: '2026-11-10T04:30:00.000Z', end: '2026-11-12T04:30:00.000Z' }}
        onChange={onChange}
      />,
    );
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    await user.click(within(grid).getByRole('button', { name: /25 November 2026/ }));
    const start = getByRole('group', { name: 'Start time' });
    await user.selectOptions(within(start).getByRole('combobox', { name: 'Hour' }), '9');
    await user.click(within(getByRole('grid')).getByRole('button', { name: /28 November 2026/ }));
    const chosen = { start: '2026-11-25T03:30:00.000Z', end: '2026-11-28T04:30:00.000Z' };
    expect(onChange).toHaveBeenLastCalledWith(chosen);
    await user.click(getByRole('button', { name: 'Done' }));
    expect(onChange).toHaveBeenLastCalledWith(chosen);
  });

  it('ends a half-chosen range at Done', async () => {
    const onChange = vi.fn();
    const { getByRole, findByRole, user } = renderWithUi(
      <DateRangePicker label="Valid" withTime defaultValue={null} onChange={onChange} />,
    );
    await user.click(getByRole('button', { name: /Calendar/ }));
    const grid = await findByRole('grid');
    const first = within(grid).getAllByRole('button', { name: /\b15 / })[0];
    await user.click(first as HTMLElement);
    expect(onChange).not.toHaveBeenCalled();
    await user.click(getByRole('button', { name: 'Done' }));
    const range = onChange.mock.lastCall?.[0] as DateRange;
    expect(range.start.slice(0, 10)).toBe(range.end.slice(0, 10));
  });

  it('says what is wrong with either end, and gives instants with a time', () => {
    const onChange = vi.fn();
    const { getByText, getAllByText, rerender } = renderWithUi(
      <DateRangePicker
        label="Valid"
        value={{ start: '2026-12-10', end: '2026-12-12' }}
        minValue="2026-12-11"
      />,
    );
    expect(getByText('Choose 11 Dec 2026 or later.')).toBeInTheDocument();
    rerender(
      <DateRangePicker
        label="Valid"
        withTime
        value={{ start: '2026-12-10T04:30:00.000Z', end: '2026-12-12T04:30:00.000Z' }}
        onChange={onChange}
        startName="from"
        endName="to"
      />,
    );
    expect(getAllByText('IST')).toHaveLength(2);
    expect(onChange).not.toHaveBeenCalled();
    rerender(<DateRangePicker label="Valid" value={null} defaultValue={null} />);
    fireEvent.blur(document.body);
  });

  it('chooses a time for each end under the calendar', async () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const { getByRole, findByRole, queryByRole, user } = renderWithUi(
      <DateRangePicker
        label="Valid"
        withTime
        defaultValue={{ start: '2026-12-10T04:30:00.000Z', end: '2026-12-12T04:30:00.000Z' }}
        onChange={onChange}
        onOpenChange={onOpenChange}
      />,
    );
    const opener = getByRole('button', { name: /Calendar/ });
    await user.click(opener);
    await findByRole('grid');
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    const start = getByRole('group', { name: 'Start time' });
    const end = getByRole('group', { name: 'End time' });
    await user.selectOptions(within(end).getByRole('combobox', { name: 'Hour' }), '6');
    await user.selectOptions(within(end).getByRole('combobox', { name: 'am or pm' }), 'pm');
    expect(onChange).toHaveBeenLastCalledWith({
      start: '2026-12-10T04:30:00.000Z',
      end: '2026-12-12T12:30:00.000Z',
    });
    await user.selectOptions(within(start).getByRole('combobox', { name: 'Minute' }), '15');
    expect(onChange).toHaveBeenLastCalledWith({
      start: '2026-12-10T04:45:00.000Z',
      end: '2026-12-12T12:30:00.000Z',
    });
    await user.click(getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(queryByRole('grid')).toBeNull();
    });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
  });
});

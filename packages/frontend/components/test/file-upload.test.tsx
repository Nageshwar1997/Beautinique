import { fireEvent, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MotionGlobalConfig } from 'motion/react';
import { useState } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  FileUpload,
  formatFileSize,
  type FileUploadItem,
  type FileUploadProps,
  type FileUploadType,
} from '../src/index.ts';
import { renderWithUi } from './render.tsx';

const MB = 1024 * 1024;
const TYPES: readonly FileUploadType[] = [
  { id: 'pdf', name: 'PDF', mime: 'application/pdf', extensions: ['.pdf'], maxBytes: 10 * MB },
  { id: 'jpeg', name: 'JPEG', mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'], maxBytes: 5 * MB },
  { id: 'png', name: 'PNG', mime: 'image/png', extensions: ['.png'], maxBytes: 5 * MB },
];

const fileOf = (name: string, type: string, bytes = 10): File => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
};
const PDF = fileOf('card.pdf', 'application/pdf');

function open(props: Partial<FileUploadProps> = {}) {
  const calls = { onChoose: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn(), onRemove: vi.fn() };
  const { container } = renderWithUi(
    <FileUpload label="PAN card" types={TYPES} files={[]} {...calls} {...props} />,
  );
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  return {
    ...calls,
    input,
    choose: (...files: File[]) => {
      if (input === null) throw new Error('There is no input of files.');
      fireEvent.change(input, { target: { files } });
    },
    field: screen.getByRole('group', { name: 'PAN card' }),
  };
}
const added: FileUploadItem = { id: 'a', name: 'PDF, 1.2 MB', state: { kind: 'added' } };

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

describe('what may be added (DS-6.2, SR-061)', () => {
  it('says the types and their sizes before anything is chosen', () => {
    const { field, input } = open({ description: 'The front of the card.' });
    expect(field).toHaveAccessibleDescription(
      'The front of the card. PDF up to 10 MB. JPEG or PNG up to 5 MB.',
    );
    expect(input?.accept).toBe('application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png');
    expect(input?.multiple).toBe(false);
  });

  it('its button opens the browser’s picker, with a press or a key', async () => {
    const { input } = open();
    if (input === null) throw new Error('There is no input of files.');
    const picker = vi.spyOn(input, 'click');
    await userEvent.click(screen.getByRole('button', { name: 'Choose a file: PAN card' }));
    await userEvent.keyboard('{Enter}');
    expect(picker).toHaveBeenCalledTimes(2);
  });

  it('gives a file that is fine to the page, with its type', () => {
    const { choose, onChoose } = open();
    choose(PDF);
    expect(onChoose.mock.calls).toEqual([[PDF, 'pdf']]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('knows a file by its ending when the browser does not know its type', () => {
    const { choose, onChoose } = open();
    const photo = fileOf('CARD.JPG', '');
    choose(photo);
    expect(onChoose).toHaveBeenCalledWith(photo, 'jpeg');
  });

  it.each([
    [fileOf('card.gif', 'image/gif'), 'card.gif is not a PDF, JPEG or PNG file.'],
    // Its ending does not make it one: the browser knows what it is.
    [fileOf('card.pdf', 'text/html'), 'card.pdf is not a PDF, JPEG or PNG file.'],
    [fileOf('card.pdf', 'application/pdf', 0), 'card.pdf is empty.'],
    [
      fileOf('card.png', 'image/png', 5 * MB + 100_000),
      'card.png is 5.1 MB. A PNG may be 5 MB at most.',
    ],
  ])('refuses one that is not, and says why', (file, why) => {
    const { choose, onChoose, field } = open();
    choose(file);
    expect(onChoose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(why);
    expect(field.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id);
    choose(PDF);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes a file of exactly the most, and one more byte not', () => {
    const { choose, onChoose } = open();
    choose(fileOf('a.png', 'image/png', 5 * MB));
    expect(onChoose).toHaveBeenCalledTimes(1);
    choose(fileOf('a.png', 'image/png', 5 * MB + 1));
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it('takes as many as there is room for', () => {
    const { choose, onChoose, input } = open({ maxFiles: 3, files: [added] });
    expect(input?.multiple).toBe(true);
    choose(PDF, PDF, PDF);
    expect(onChoose).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent('Add up to 3 files.');
  });

  it('a file dropped on it is one that is chosen', () => {
    const { onChoose } = open();
    const zone = screen.getByRole('button', { name: 'Choose a file: PAN card' }).parentElement;
    if (zone === null) throw new Error('There is nowhere to drop.');
    // Not taken, the browser would open the file in place of the page.
    expect(fireEvent.dragOver(zone)).toBe(false);
    expect(zone).toHaveAttribute('data-over');
    expect(fireEvent.drop(zone, { dataTransfer: { files: [PDF] } })).toBe(false);
    expect(zone).not.toHaveAttribute('data-over');
    expect(onChoose).toHaveBeenCalledWith(PDF, 'pdf');
  });
});

describe('a file on its way', () => {
  it('shows how much is sent, and can be stopped', async () => {
    const { onCancel } = open({
      files: [{ id: 'a', name: 'card.pdf', state: { kind: 'sending', sent: 0.404 } }],
    });
    const bar = screen.getByRole('progressbar', { name: 'Sending' });
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel card.pdf' }));
    expect(onCancel).toHaveBeenCalledWith('a');
  });

  it.each([
    [{ kind: 'sending' }, 'Sending'],
    [{ kind: 'checking' }, 'Checking the file'],
  ] as const)('has no number while there is none (%o)', (state, name) => {
    open({ files: [{ id: 'a', name: 'card.pdf', state }] });
    expect(screen.getByRole('progressbar', { name })).not.toHaveAttribute('aria-valuenow');
  });

  it('one that failed says why, and is tried again or put away', async () => {
    const { onRetry, onCancel } = open({
      files: [
        { id: 'a', name: 'card.pdf', state: { kind: 'failed', message: 'The file was not sent.' } },
      ],
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'card.pdf: Not added. The file was not sent.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again: card.pdf' }));
    expect(onRetry).toHaveBeenCalledWith('a');
    await userEvent.click(screen.getByRole('button', { name: 'Put card.pdf away' }));
    expect(onCancel).toHaveBeenCalledWith('a');
  });

  it('"Try again" counts down while the server is busy, and is not there when it does not help', () => {
    const state = { kind: 'failed', message: 'Busy right now.' } as const;
    open({
      files: [
        { id: 'a', name: 'one', state, retry: 'waiting', retryLabel: 'Try again in 0:30' },
        { id: 'b', name: 'two', state, retry: 'none' },
      ],
      maxFiles: 3,
    });
    expect(screen.getByRole('button', { name: 'Try again in 0:30: one' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /: two$/ })).toBeNull();
  });

  it('one that is added has the page’s actions, and goes with "Remove"', async () => {
    const { onRemove } = open({
      files: [{ ...added, detail: 'Added 30 Dec 2026', actions: <button>View</button> }],
    });
    const row = within(screen.getByRole('list'));
    expect(row.getByText('Added 30 Dec 2026')).toBeInTheDocument();
    expect(row.getByRole('button', { name: 'View' })).toBeInTheDocument();
    await userEvent.click(row.getByRole('button', { name: 'Remove PDF, 1.2 MB' }));
    expect(onRemove).toHaveBeenCalledWith('a');
  });

  it('a new file takes the place of the only one', () => {
    const { choose, onChoose } = open({ files: [added] });
    expect(
      screen.getByRole('button', { name: 'Choose another file: PAN card' }),
    ).toBeInTheDocument();
    choose(PDF);
    expect(onChoose).toHaveBeenCalledTimes(1);
  });
});

describe('when nothing can be added', () => {
  it('uploads that are off say it at the button (DS-6.7)', () => {
    const { onChoose } = open({ disabledReason: 'Uploads are paused right now.' });
    const button = screen.getByRole('button', { name: 'Choose a file: PAN card' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/Uploads are paused right now\./);
    const zone = button.parentElement;
    if (zone === null) throw new Error('There is nowhere to drop.');
    fireEvent.drop(zone, { dataTransfer: { files: [PDF] } });
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('a full field says how many are the most', () => {
    open({ maxFiles: 1 + 1, files: [added, { ...added, id: 'b' }] });
    expect(screen.getByRole('button', { name: 'Choose a file: PAN card' })).toBeDisabled();
    expect(
      screen.getByText('2 files are the most. Remove one to add another.'),
    ).toBeInTheDocument();
  });

  it('a field to read has its files, and no way to change them', () => {
    const { field, input } = open({ isReadOnly: true, files: [added] });
    expect(input).toBeNull();
    expect(within(field).queryByRole('button')).toBeNull();
    expect(field).not.toHaveAccessibleDescription(/up to/);
  });
});

describe('the focus (DS-8.4)', () => {
  function Files({ maxFiles = 1, left = 0 }: { maxFiles?: number; left?: number }) {
    const [files, setFiles] = useState<FileUploadItem[]>([added]);
    return (
      <FileUpload
        label="PAN card"
        types={TYPES}
        files={files}
        maxFiles={maxFiles}
        onChoose={vi.fn()}
        onCancel={vi.fn()}
        onRetry={vi.fn()}
        onRemove={() => {
          setFiles(files.slice(0, left));
        }}
      />
    );
  }

  it('goes to the button when the row that had it goes', async () => {
    renderWithUi(<Files />);
    screen.getByRole('button', { name: 'Remove PDF, 1.2 MB' }).focus();
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => {
      expect(screen.getByRole('button', { name: 'Choose a file: PAN card' })).toHaveFocus();
    });
  });
});

describe('formatFileSize', () => {
  it.each([
    [1, '1 KB'],
    [700, '1 KB'],
    [640 * 1024, '640 KB'],
    [MB, '1 MB'],
    [1.25 * MB, '1.3 MB'],
    [10 * MB, '10 MB'],
  ])('%i bytes are %s', (bytes, words) => {
    expect(formatFileSize(bytes)).toBe(words);
  });
});

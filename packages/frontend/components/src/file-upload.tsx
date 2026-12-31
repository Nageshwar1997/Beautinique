import {
  CloseIcon,
  DeleteIcon,
  DocumentIcon,
  ErrorIcon,
  ImageIcon,
  RefreshIcon,
  SuccessIcon,
  UploadIcon,
} from '@beautinique/frontend-icons';
import { AnimatePresence, m } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import { FileTrigger } from 'react-aria-components';

import { Button, IconButton } from './button.tsx';
import { ProgressBar } from './feedback.tsx';
import { fieldStyles } from './field.tsx';
import { cn } from './merge.ts';
import { useMotionPreset } from './provider.tsx';

// The field of files (DS-6.2, SR-061): it says beforehand what may be added, looks at the type and
// the size of what was chosen, and shows each file on its way. It sends nothing itself: the page
// gives each file its state, and is told what the person asks for.

/** A type of file that may be added. */
export interface FileUploadType {
  /** What the page calls it: given back with a chosen file. */
  id: string;
  /** What a person calls it, such as "PDF". */
  name: string;
  mime: string;
  /** With the dot, in small letters: for a file whose type the browser does not know. */
  extensions: readonly string[];
  maxBytes: number;
}

/** Where a file is on its way. */
export type FileUploadState =
  /** `sent` from 0 to 1; left out while the server is asked where the file goes. */
  | { kind: 'sending'; sent?: number }
  /** All of it is there, and the server looks at it. */
  | { kind: 'checking' }
  /** The page's words on what went wrong. */
  | { kind: 'failed'; message: ReactNode }
  | { kind: 'added' };

export interface FileUploadItem {
  id: string;
  /** The chosen file's name while it is on its way; later what the page knows it by. */
  name: string;
  /** Under the name, such as its size and its day. */
  detail?: ReactNode;
  isImage?: boolean;
  state: FileUploadState;
  /** The words of "Try again", such as a countdown while it has to wait. @default 'Try again' */
  retryLabel?: string;
  /** "Try again" waits, or does not help. */
  retry?: 'ready' | 'waiting' | 'none';
  /** The page's own actions on an added file, such as "View". */
  actions?: ReactNode;
}

export interface FileUploadProps {
  /** Always shown above the field (DS-6.11). */
  label: string;
  /** A hint under the label. The types and their sizes follow it by themselves. */
  description?: ReactNode;
  errorMessage?: ReactNode;
  types: readonly FileUploadType[];
  files: readonly FileUploadItem[];
  /** With 1, a new file takes the place of the one that is there. @default 1 */
  maxFiles?: number;
  /** A file whose type and size are fine; one call for each. */
  onChoose: (file: File, type: string) => void;
  /** Stops one that is on its way, or puts away one that failed. */
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  /** Left out, an added file stays. */
  onRemove?: (id: string) => void;
  /** Why no file can be added now, said at the button (DS-6.7): the button is off. */
  disabledReason?: ReactNode;
  /** Files are shown, and none is added or removed. */
  isReadOnly?: boolean;
  className?: string;
}

const KB = 1024;
const MB = KB * KB;
const size = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

/** A file's size in words: "640 KB", "1.2 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes >= MB) return `${size.format(bytes / MB)} MB`;
  // Never "0 KB" of a file that has something in it.
  return `${size.format(Math.max(1, Math.round(bytes / KB)))} KB`;
}

const either = new Intl.ListFormat('en-IN', { type: 'disjunction' });
const namesOf = (types: readonly FileUploadType[]) => either.format(types.map(({ name }) => name));

/** "PDF up to 10 MB. JPEG, PNG or WebP up to 5 MB." */
function limitsOf(types: readonly FileUploadType[]): string {
  const bySize = new Map<number, FileUploadType[]>();
  for (const type of types) {
    const same = bySize.get(type.maxBytes);
    if (same === undefined) bySize.set(type.maxBytes, [type]);
    else same.push(type);
  }
  return [...bySize]
    .map(([maxBytes, same]) => `${namesOf(same)} up to ${formatFileSize(maxBytes)}.`)
    .join(' ');
}

/** The type of a chosen file, or why it cannot be added. */
function check(
  file: File,
  types: readonly FileUploadType[],
): { type: string } | { refused: string } {
  const name = file.name.toLowerCase();
  const type = types.find(({ mime, extensions }) =>
    file.type === '' ? extensions.some((one) => name.endsWith(one)) : mime === file.type,
  );
  if (type === undefined) return { refused: `${file.name} is not a ${namesOf(types)} file.` };
  if (file.size === 0) return { refused: `${file.name} is empty.` };
  if (file.size > type.maxBytes) {
    return {
      refused: `${file.name} is ${formatFileSize(file.size)}. A ${type.name} may be ${formatFileSize(type.maxBytes)} at most.`,
    };
  }
  return { type: type.id };
}

/** What a screen reader hears as a file moves on: the percentage is the progress bar's. */
const WORDS: Readonly<Record<FileUploadState['kind'], string>> = {
  sending: 'Sending',
  checking: 'Checking the file',
  failed: 'Not added',
  added: 'Added',
};

const { root, head, body, label: labelStyle, description: hintStyle, error } = fieldStyles();

function StateIcon({ item: { state, isImage = false } }: { item: FileUploadItem }) {
  const preset = useMotionPreset();
  const isFailed = state.kind === 'failed';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-colors duration-base ease-standard',
        isFailed ? 'bg-error-subtle text-error' : 'bg-brand-subtle text-brand-subtle-foreground',
      )}
    >
      {isImage ? <ImageIcon size={20} /> : <DocumentIcon size={20} />}
      {state.kind === 'added' ? (
        <m.span
          className="absolute -end-1 -bottom-1 inline-flex rounded-full bg-surface text-success"
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={preset.pop}
        >
          <SuccessIcon size={16} />
        </m.span>
      ) : null}
    </span>
  );
}

interface RowProps extends Pick<FileUploadProps, 'onCancel' | 'onRetry' | 'onRemove'> {
  item: FileUploadItem;
  isReadOnly: boolean;
  /** The row is off the page, after its way out. */
  onGone: () => void;
}

function Row({ item, isReadOnly, onCancel, onRetry, onRemove, onGone }: RowProps) {
  useEffect(() => onGone, [onGone]);
  const { id, name, detail, state, retry = 'ready', retryLabel = 'Try again', actions } = item;
  const isAdded = state.kind === 'added';
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 shadow-xs">
      <div className="flex items-center gap-3">
        <StateIcon item={item} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium wrap-anywhere text-foreground">{name}</p>
          {detail === undefined ? null : <p className="text-sm text-foreground-muted">{detail}</p>}
        </div>
        {isAdded ? (
          isReadOnly || onRemove === undefined ? null : (
            <IconButton
              label={`Remove ${name}`}
              icon={<DeleteIcon size={20} />}
              onPress={() => {
                onRemove(id);
              }}
            />
          )
        ) : (
          <IconButton
            label={state.kind === 'failed' ? `Put ${name} away` : `Cancel ${name}`}
            icon={<CloseIcon size={20} />}
            onPress={() => {
              onCancel(id);
            }}
          />
        )}
      </div>
      {state.kind === 'sending' ? (
        <ProgressBar
          label="Sending"
          {...(state.sent === undefined
            ? { isIndeterminate: true }
            : { value: Math.round(state.sent * 100) })}
        />
      ) : null}
      {state.kind === 'checking' ? <ProgressBar label="Checking the file" isIndeterminate /> : null}
      {state.kind === 'failed' ? (
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className={error()}>
            <ErrorIcon size={16} className="mt-0.5 shrink-0" />
            <span>{state.message}</span>
          </p>
          {retry === 'none' ? null : (
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 tabular-nums"
              startIcon={<RefreshIcon size={16} />}
              isDisabled={retry === 'waiting'}
              aria-label={`${retryLabel}: ${name}`}
              onPress={() => {
                onRetry(id);
              }}
            >
              {retryLabel}
            </Button>
          )}
        </div>
      ) : null}
      {isAdded && actions !== undefined ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

/**
 * Files that a person adds one by one, with the button or by dropping them on the field (SR-061,
 * DS-6.2): the type and the size are looked at before anything is sent, each file shows how far it
 * is and can be stopped, tried again or removed, and a screen reader hears where each one is. The
 * focus stays in the field when the button that had it goes.
 */
export function FileUpload({
  label,
  description,
  errorMessage,
  types,
  files,
  maxFiles = 1,
  onChoose,
  onCancel,
  onRetry,
  onRemove,
  disabledReason,
  isReadOnly = false,
  className,
}: FileUploadProps) {
  const preset = useMotionPreset();
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const hadFocus = useRef(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [isOver, setOver] = useState(false);

  const room = maxFiles === 1 ? 1 : maxFiles - files.length;
  const isFull = room <= 0;
  const isOff = disabledReason !== undefined || isFull;
  const problem = refused ?? errorMessage;

  // "Cancel", "Try again" and "Remove" go with what they did, a row only after its way out, and the
  // button is off once the field is full: the focus goes with them, if the field had it (DS-8.4).
  const keepFocus = useCallback(() => {
    if (!hadFocus.current || document.activeElement !== document.body) return;
    if (button.current === null || button.current.disabled) field.current?.focus();
    else button.current.focus();
  }, []);
  useEffect(keepFocus, [keepFocus, files, isOff]);

  const choose = (chosen: readonly File[]) => {
    let left = room;
    let why: string | null = null;
    for (const file of chosen) {
      const checked = check(file, types);
      if ('refused' in checked) why ??= checked.refused;
      else if (left > 0) {
        left -= 1;
        onChoose(file, checked.type);
      } else why ??= maxFiles === 1 ? 'Add one file only.' : `Add up to ${String(maxFiles)} files.`;
    }
    setRefused(why);
  };
  const drag = (over: boolean) => (event: DragEvent) => {
    // Not taken, the browser would open the file in place of the page.
    event.preventDefault();
    setOver(over && !isOff);
  };

  const hintId = `${id}-hint`;
  const problemId = `${id}-problem`;
  const offId = `${id}-off`;
  const describedBy = [
    hintId,
    problem === undefined ? '' : problemId,
    disabledReason === undefined ? '' : offId,
  ]
    .filter((part) => part !== '')
    .join(' ');

  return (
    <div
      ref={field}
      role="group"
      tabIndex={-1}
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy}
      className={cn(root(), 'rounded-md focus-visible:focus-ring', className)}
      onFocus={() => {
        hadFocus.current = true;
      }}
      onBlur={({ relatedTarget }) => {
        // Not told of a button that goes, only of a person who leaves: then it is not brought back.
        hadFocus.current = field.current?.contains(relatedTarget) ?? false;
      }}
    >
      <div className={head()}>
        <p id={`${id}-label`} className={labelStyle()}>
          {label}
        </p>
        <p id={hintId} className={hintStyle()}>
          {description === undefined ? null : <>{description} </>}
          {isReadOnly ? null : limitsOf(types)}
        </p>
      </div>
      <div className={body()}>
        {files.length === 0 ? null : (
          <ul className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {files.map((item) => (
                <m.li
                  key={item.id}
                  initial={{ opacity: 0, y: preset.rise }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: preset.exit }}
                  transition={preset.enter}
                >
                  <Row
                    item={item}
                    isReadOnly={isReadOnly}
                    onCancel={onCancel}
                    onRetry={onRetry}
                    onGone={keepFocus}
                    {...(onRemove === undefined ? {} : { onRemove })}
                  />
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
        {isReadOnly ? null : (
          <div
            data-over={isOver ? '' : undefined}
            className={cn(
              'flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface px-2 py-4 text-center transition-colors duration-base ease-standard',
              'data-over:border-brand data-over:bg-brand-subtle',
              problem !== undefined && 'border-error',
              isOff && 'bg-surface-muted',
            )}
            onDragEnter={drag(true)}
            onDragOver={drag(true)}
            onDragLeave={drag(false)}
            onDrop={(event) => {
              drag(false)(event);
              if (!isOff) choose([...event.dataTransfer.files]);
            }}
          >
            <FileTrigger
              acceptedFileTypes={types.flatMap(({ mime, extensions }) => [mime, ...extensions])}
              allowsMultiple={maxFiles > 1}
              onSelect={(chosen) => {
                if (chosen !== null) choose([...chosen]);
              }}
            >
              <Button
                ref={button}
                variant="outline"
                startIcon={<UploadIcon size={20} />}
                // In a narrow card its words take two lines, and it stays inside.
                className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
                isDisabled={isOff}
                aria-describedby={describedBy}
                aria-label={`${maxFiles === 1 && files.length > 0 ? 'Choose another file' : 'Choose a file'}: ${label}`}
              >
                {maxFiles === 1 && files.length > 0 ? 'Choose another file' : 'Choose a file'}
              </Button>
            </FileTrigger>
            {disabledReason !== undefined ? (
              <p id={offId} className="text-sm text-foreground-muted">
                {disabledReason}
              </p>
            ) : isFull ? (
              <p className="text-sm text-foreground-muted">
                {`${String(maxFiles)} files are the most. Remove one to add another.`}
              </p>
            ) : (
              // Dropping needs a mouse; the button does the same for everyone.
              <p
                aria-hidden="true"
                className="hidden text-sm text-foreground-muted pointer-fine:block"
              >
                or drop it here
              </p>
            )}
          </div>
        )}
        {problem === undefined ? null : (
          <m.p
            key={refused ?? 'given'}
            id={problemId}
            {...(refused === null ? {} : { role: 'alert' })}
            className={error()}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={preset.enter}
          >
            <ErrorIcon size={16} className="mt-0.5 shrink-0" />
            <span className="wrap-anywhere">{problem}</span>
          </m.p>
        )}
      </div>
      <div role="status" aria-atomic="false" className="sr-only">
        {files.map(({ id: key, name, state }) => (
          <p key={key}>
            {name}: {WORDS[state.kind]}
            {state.kind === 'failed' ? <>. {state.message}</> : null}
          </p>
        ))}
      </div>
    </div>
  );
}

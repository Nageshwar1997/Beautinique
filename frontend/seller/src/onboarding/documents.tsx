import { PASSING_ERROR_KINDS, sendFile, toUiError } from '@beautinique/frontend-api-client';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import {
  Alert,
  Button,
  Dialog,
  FileUpload,
  formatFileSize,
  type FileUploadItem,
  type FileUploadState,
} from '@beautinique/frontend-components';
import {
  DOCUMENT_TYPES,
  documentItem,
  documentsOf,
  isImage,
  type OpenDocument,
} from '@beautinique/frontend-sellers';
import {
  ApiError,
  SELLER_DOCUMENT_MAX,
  type SellerApplication,
  type SellerDocument,
  type SellerDocumentKind,
  type SellerDocumentType,
} from '@beautinique/shared-contracts';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { useSellerClient } from '../seller.tsx';
import { useKeep } from './application.tsx';
import { useHold } from './hold.tsx';

// The documents of an application (D-552 rule 8). A file is kept as soon as it is there, apart from
// the form's Save, in three steps: the server signs an address, the browser sends the file straight
// to the private storage (SR-007), and the server checks it and joins it to the application. A step
// that failed goes on from where it stopped: a file that is sent is not sent twice. The certificate
// of a new state goes the same way (D-553 rule 10).

/** An image is made again before it is kept: how long to wait before each time it is asked about. */
export const CHECK_WAITS_MS: readonly number[] = [1000, 2000, 3000, 5000, 5000, 10_000, 10_000];
/** A wait longer than this is not counted down: the server's words say when. */
const COUNTDOWN_MAX_S = 10 * 60;
/** The address ran out, or nothing is there: the whole of it again. */
const SEND_AGAIN: ReadonlySet<string> = new Set(['MEDIA_UPLOAD_EXPIRED', 'MEDIA_NOT_READY']);

/** Waits, unless it is stopped first. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      window.clearTimeout(timer);
      reject(new ApiError(0, 'ABORTED', 'Stopped.', undefined));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });

/** The time of the app's clock, in milliseconds. */
function useNow() {
  const { clock } = useDashboardAuth();
  return useCallback(() => clock.now().getTime(), [clock]);
}

/** The seconds until a time, counted down; 0 once it is there. */
function useSecondsTo(time: number): number {
  const read = useNow();
  const [now, setNow] = useState(read);
  const isOver = time <= now;
  useEffect(() => {
    if (time <= read()) return;
    setNow(read());
    const timer = window.setInterval(() => {
      setNow(read());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [time, isOver, read]);
  return Math.max(0, Math.ceil((time - now) / 1000));
}

type Stoppable = { signal: AbortSignal };

/** The calls that a field of files makes. */
export interface FileSteps {
  /** Asks for an address to send a file to. */
  sign: (
    file: { type: SellerDocumentType; bytes: number },
    options: Stoppable,
  ) => Promise<{ documentId: string; upload: Parameters<typeof sendFile>[0] }>;
  /** Joins a sent file; false while it is not ready yet. */
  add: (documentId: string, options: Stoppable) => Promise<boolean>;
  /** Reads again what the files are of. */
  readAgain: () => Promise<unknown>;
}

interface Sending {
  id: string;
  file: File;
  type: SellerDocumentType;
  state: FileUploadState;
  /** The server knows it by this once the file is sent: then only the last step is made again. */
  documentId: string | undefined;
  canRetry: boolean;
}

/** The files on their way to one field. */
function useSending({ sign, add, readAgain }: FileSteps) {
  const now = useNow();
  const [files, setFiles] = useState<readonly Sending[]>([]);
  /** The card of each sent file by its document, which goes on in that one once it is added. */
  const [cards, setCards] = useState<ReadonlyMap<string, string>>(new Map());
  /** The words of a server that takes no files now, until it takes one again (DS-6.7). */
  const [paused, setPaused] = useState<string>();
  const [waitsUntil, setWaitsUntil] = useState(0);
  const stops = useRef(new Map<string, AbortController>());
  const count = useRef(0);
  useEffect(() => {
    const all = stops.current;
    return () => {
      for (const stop of all.values()) stop.abort();
    };
  }, []);

  const drop = (id: string) => {
    stops.current.get(id)?.abort();
    stops.current.delete(id);
    setFiles((all) => all.filter((one) => one.id !== id));
    // With the file that was turned away gone, a new one asks whether files are taken again.
    setPaused(undefined);
  };
  const change = (id: string, its: Partial<Sending>) => {
    setFiles((all) => all.map((one) => (one.id === id ? { ...one, ...its } : one)));
  };

  const run = async ({ id, file, type, documentId: sent }: Sending) => {
    const stop = new AbortController();
    const { signal } = stop;
    stops.current.set(id, stop);
    let documentId = sent;
    try {
      if (documentId === undefined) {
        change(id, { state: { kind: 'sending' } });
        const signed = await sign({ type, bytes: file.size }, { signal });
        setPaused(undefined);
        await sendFile(signed.upload, file, {
          signal,
          onProgress: (part) => {
            change(id, { state: { kind: 'sending', sent: part } });
          },
        });
        const joining = signed.documentId;
        setCards((all) => new Map(all).set(joining, id));
        documentId = joining;
      }
      change(id, { state: { kind: 'checking' }, documentId });
      for (const wait of [...CHECK_WAITS_MS, null]) {
        if (await add(documentId, { signal })) {
          // The page has the document a moment after the answer: until then the card stays.
          await pause(0, signal);
          drop(id);
          return;
        }
        if (wait !== null) await pause(wait, signal);
      }
      change(id, {
        state: { kind: 'failed', message: 'It is taking longer than usual. Try again in a while.' },
        canRetry: true,
      });
    } catch (error) {
      if (signal.aborted) return;
      const failure = toUiError(error);
      const code = error instanceof ApiError ? error.code : '';
      const isPaused = failure.kind === 'paused';
      if (isPaused) setPaused(failure.message);
      const seconds = failure.retryAfterSeconds ?? 0;
      const isLong = seconds > COUNTDOWN_MAX_S;
      if (seconds > 0 && !isLong) setWaitsUntil(now() + seconds * 1000);
      if (failure.kind === 'conflict') void readAgain();
      change(id, {
        state: { kind: 'failed', message: failure.message },
        documentId: SEND_AGAIN.has(code) ? undefined : documentId,
        canRetry:
          isPaused ||
          SEND_AGAIN.has(code) ||
          code === 'UPLOAD_FAILED' ||
          (PASSING_ERROR_KINDS.has(failure.kind) && !isLong),
      });
    }
  };

  return {
    files,
    cards,
    paused,
    waitsUntil,
    choose(file: File, type: SellerDocumentType, isOnly: boolean) {
      if (isOnly) for (const { id } of files) drop(id);
      count.current += 1;
      const next: Sending = {
        id: `sending-${String(count.current)}`,
        file,
        type,
        state: { kind: 'sending' },
        documentId: undefined,
        canRetry: false,
      };
      setFiles((all) => (isOnly ? [next] : [...all, next]));
      void run(next);
    },
    retry: (id: string) => {
      const file = files.find((one) => one.id === id);
      if (file !== undefined) void run(file);
    },
    drop,
  };
}

/** Opens a document of the application. */
export function useOpenDocument(): OpenDocument {
  const client = useSellerClient();
  return ({ id }) => client.documentLink({ params: { documentId: id } });
}

export interface FileFieldProps {
  label: string;
  description?: ReactNode;
  /** The ones that are there. */
  documents: readonly SellerDocument[];
  /** With one alone, a new one takes its place. */
  max: number;
  steps: FileSteps;
  open?: OpenDocument;
  /** Removes one, after a question; left out where one is only replaced. */
  remove?: (documentId: string) => Promise<void>;
}

/** A field of documents: what is there, what is on its way, and a new one. */
export function FileField({
  label,
  description,
  documents: there,
  max,
  steps,
  open,
  remove,
}: FileFieldProps) {
  const sending = useSending(steps);
  const seconds = useSecondsTo(sending.waitsUntil);
  const [toRemove, setToRemove] = useState<{ documentId: string; name: string }>();
  const [isAsking, setAsking] = useState(false);
  const [removal, setRemoval] = useState<{ isPending: boolean; error?: string }>({
    isPending: false,
  });
  const cardOf = (documentId: string) => sending.cards.get(documentId) ?? documentId;
  // One card from the chosen file to the document: two of them, or none for a moment, would flash.
  const added = there.map((one, at) => ({
    ...documentItem(one, { label, at, of: there.length, ...(open === undefined ? {} : { open }) }),
    id: cardOf(one.id),
  }));
  const taken = new Set(added.map(({ id }) => id));
  const countdown = `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
  const onItsWay = sending.files
    .filter(({ id }) => !taken.has(id))
    .map(({ id, file, type, state, canRetry }): FileUploadItem => ({
      id,
      name: file.name,
      detail: formatFileSize(file.size),
      isImage: isImage(type),
      state,
      retry: !canRetry ? 'none' : seconds > 0 ? 'waiting' : 'ready',
      retryLabel: seconds > 0 ? `Try again in ${countdown}` : 'Try again',
    }));
  useHold(sending.files.some(({ state }) => state.kind !== 'failed') ? 'file' : null);
  const close = () => {
    setAsking(false);
  };
  return (
    <>
      <FileUpload
        label={label}
        description={description}
        types={DOCUMENT_TYPES}
        // The one that is there stays until the new one has taken its place.
        files={[...added, ...onItsWay]}
        maxFiles={max}
        disabledReason={sending.paused}
        onChoose={(file, type) => {
          sending.choose(file, type as SellerDocumentType, max === 1);
        }}
        onCancel={sending.drop}
        onRetry={sending.retry}
        {...(remove === undefined
          ? {}
          : {
              onRemove: (id: string) => {
                const at = added.findIndex((one) => one.id === id);
                const document = there[at];
                if (document === undefined) return;
                setToRemove({ documentId: document.id, name: added[at]?.name ?? '' });
                setRemoval({ isPending: false });
                setAsking(true);
              },
            })}
      />
      <Dialog
        role="alertdialog"
        size="sm"
        title="Remove this file?"
        isOpen={isAsking}
        onOpenChange={(open) => {
          if (!open && !removal.isPending) close();
        }}
        footer={() => (
          <>
            <Button variant="outline" isDisabled={removal.isPending} onPress={close}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              isPending={removal.isPending}
              onPress={() => {
                if (toRemove === undefined || remove === undefined) return;
                setRemoval({ isPending: true });
                const { documentId } = toRemove;
                remove(documentId).then(
                  () => {
                    // Its sending may have failed on the way back: that does not come back either.
                    sending.drop(cardOf(documentId));
                    setRemoval({ isPending: false });
                    close();
                  },
                  (error: unknown) => {
                    setRemoval({ isPending: false, error: toUiError(error).message });
                    // It may be gone all the same, by this press or in another tab.
                    void steps.readAgain();
                  },
                );
              }}
            >
              Remove
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-3">
          <p>
            {label}: {toRemove?.name}. It is deleted at once, and cannot be brought back.
          </p>
          {removal.error === undefined ? null : (
            <Alert tone="error" live>
              {removal.error}
            </Alert>
          )}
        </div>
      </Dialog>
    </>
  );
}

export interface DocumentFieldProps {
  application: SellerApplication;
  kind: SellerDocumentKind;
  stateCode?: number | null;
  label: string;
  description?: ReactNode;
}

/** The field of one kind of document of the application. */
export function DocumentField({
  application,
  kind,
  stateCode = null,
  label,
  description,
}: DocumentFieldProps) {
  const client = useSellerClient();
  const { keep, readAgain } = useKeep();
  return (
    <FileField
      label={label}
      description={description}
      documents={documentsOf(application.documents, kind, stateCode)}
      max={SELLER_DOCUMENT_MAX[kind]}
      open={useOpenDocument()}
      steps={{
        sign: (file, options) =>
          client.documentUpload({ body: { kind, stateCode, ...file } }, options),
        add: async (documentId, options) => {
          const after = await client.documentAdd({ params: { documentId } }, options);
          if (after.added) keep(after.application);
          return after.added;
        },
        readAgain,
      }}
      remove={async (documentId) => {
        keep(await client.documentRemove({ params: { documentId } }));
      }}
    />
  );
}

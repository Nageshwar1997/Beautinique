import { PASSING_ERROR_KINDS, sendFile, toUiError } from '@beautinique/frontend-api-client';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import {
  Alert,
  Button,
  Dialog,
  FileUpload,
  Link,
  formatFileSize,
  type FileUploadItem,
  type FileUploadState,
  type FileUploadType,
} from '@beautinique/frontend-components';
import {
  ApiError,
  SELLER_DOCUMENT_MAX,
  SELLER_DOCUMENT_MAX_BYTES,
  SELLER_DOCUMENT_TYPES,
  type SellerApplication,
  type SellerDocument,
  type SellerDocumentKind,
  type SellerDocumentType,
} from '@beautinique/shared-contracts';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { useSellerClient } from '../seller.tsx';
import { dayOf, useKeep } from './application.tsx';
import { useHold } from './hold.tsx';

// The documents of an application (D-552 rule 8). A file is kept as soon as it is there, apart from
// the form's Save, in three steps: the server signs an address, the browser sends the file straight
// to the private storage (SR-007), and the server checks it and joins it to the application. A step
// that failed goes on from where it stopped: a file that is sent is not sent twice.

const TYPE: Readonly<Record<SellerDocumentType, Omit<FileUploadType, 'id' | 'maxBytes'>>> =
  Object.freeze({
    pdf: { name: 'PDF', mime: 'application/pdf', extensions: ['.pdf'] },
    jpeg: { name: 'JPEG', mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
    png: { name: 'PNG', mime: 'image/png', extensions: ['.png'] },
    webp: { name: 'WebP', mime: 'image/webp', extensions: ['.webp'] },
  });
export const DOCUMENT_TYPES: readonly FileUploadType[] = SELLER_DOCUMENT_TYPES.map((id) => ({
  id,
  maxBytes: SELLER_DOCUMENT_MAX_BYTES[id],
  ...TYPE[id],
}));

/** An image is made again before it is kept: how long to wait before each time it is asked about. */
export const CHECK_WAITS_MS: readonly number[] = [1000, 2000, 3000, 5000, 5000, 10_000, 10_000];
/** A wait longer than this is not counted down: the server's words say when. */
const COUNTDOWN_MAX_S = 10 * 60;
/** The address ran out, or nothing is there: the whole of it again. */
const SEND_AGAIN: ReadonlySet<string> = new Set(['MEDIA_UPLOAD_EXPIRED', 'MEDIA_NOT_READY']);

const isImage = (type: SellerDocumentType) => type !== 'pdf';
/** "PDF, 1.2 MB": a file's own name is never kept. */
export const documentWords = ({ type, bytes }: Pick<SellerDocument, 'type' | 'bytes'>) =>
  `${TYPE[type].name}, ${formatFileSize(bytes)}`;

/** The documents of a kind, and of a state for a certificate of GST. */
export const documentsOf = (
  { documents }: SellerApplication,
  kind: SellerDocumentKind,
  stateCode: number | null = null,
) => documents.filter((one) => one.kind === kind && one.stateCode === stateCode);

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
function useSending(kind: SellerDocumentKind, stateCode: number | null) {
  const client = useSellerClient();
  const { keep, readAgain } = useKeep();
  const now = useNow();
  const [files, setFiles] = useState<readonly Sending[]>([]);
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
        const signed = await client.documentUpload(
          { body: { kind, stateCode, type, bytes: file.size } },
          { signal },
        );
        setPaused(undefined);
        await sendFile(signed.upload, file, {
          signal,
          onProgress: (part) => {
            change(id, { state: { kind: 'sending', sent: part } });
          },
        });
        documentId = signed.documentId;
      }
      change(id, { state: { kind: 'checking' }, documentId });
      for (const wait of [...CHECK_WAITS_MS, null]) {
        const { added, application } = await client.documentAdd(
          { params: { documentId } },
          { signal },
        );
        if (added) {
          keep(application);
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

/**
 * Opens a document: an image in a tab of its own, a PDF as a download (D-552 rule 8). Its link lives
 * 5 minutes, so it is asked for with the press, and stays as a link for a browser that opened none.
 */
export function ViewDocument({ document, name }: { document: SellerDocument; name: string }) {
  const client = useSellerClient();
  const [state, setState] = useState<{ url?: string; error?: string; isPending?: boolean }>({});
  const act = isImage(document.type) ? 'View' : 'Download';
  useEffect(() => {
    if (state.url === undefined) return;
    const timer = window.setTimeout(() => {
      setState({});
    }, 4.5 * 60_000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state.url]);
  if (state.url !== undefined) {
    return (
      <Link
        href={state.url}
        target="_blank"
        rel="noopener noreferrer"
        variant="standalone"
        aria-label={`Open ${name} in a new tab`}
      >
        Open
      </Link>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        isPending={state.isPending ?? false}
        aria-label={`${act} ${name}`}
        onPress={() => {
          setState({ isPending: true });
          client.documentLink({ params: { documentId: document.id } }).then(
            ({ url }) => {
              window.open(url, '_blank', 'noopener,noreferrer');
              setState({ url });
            },
            (error: unknown) => {
              setState({ error: toUiError(error, client.documentLink.route).message });
            },
          );
        }}
      >
        {act}
      </Button>
      {state.error === undefined ? null : (
        <span role="alert" className="text-sm text-error">
          {state.error}
        </span>
      )}
    </span>
  );
}

/** Documents to read only, once the application is sent or approved. */
export function DocumentList({
  label,
  documents,
}: {
  label: string;
  documents: readonly SellerDocument[];
}) {
  return (
    <FileUpload
      label={label}
      types={DOCUMENT_TYPES}
      files={documents.map((one, at) => itemOf(one, label, at, documents.length))}
      maxFiles={Math.max(1, documents.length)}
      isReadOnly
      onChoose={() => undefined}
      onCancel={() => undefined}
      onRetry={() => undefined}
    />
  );
}

function itemOf(
  document: SellerDocument,
  label: string,
  at: number,
  of: number,
): FileUploadItem & { document: SellerDocument } {
  const words = documentWords(document);
  const name = of > 1 ? `${String(at + 1)}. ${words}` : words;
  return {
    id: document.id,
    name,
    detail: `Added ${dayOf(document.addedAt)}`,
    isImage: isImage(document.type),
    state: { kind: 'added' },
    actions: <ViewDocument document={document} name={`${label}: ${name}`} />,
    document,
  };
}

export interface DocumentFieldProps {
  application: SellerApplication;
  kind: SellerDocumentKind;
  stateCode?: number | null;
  label: string;
  description?: ReactNode;
}

/** The field of one kind of document: what is there, what is on its way, and a new one. */
export function DocumentField({
  application,
  kind,
  stateCode = null,
  label,
  description,
}: DocumentFieldProps) {
  const client = useSellerClient();
  const { keep, readAgain } = useKeep();
  const sending = useSending(kind, stateCode);
  const seconds = useSecondsTo(sending.waitsUntil);
  const [toRemove, setToRemove] = useState<{ id: string; name: string }>();
  const [isAsking, setAsking] = useState(false);
  const [removal, setRemoval] = useState<{ isPending: boolean; error?: string }>({
    isPending: false,
  });
  const max = SELLER_DOCUMENT_MAX[kind];
  const there = documentsOf(application, kind, stateCode);
  const added = there.map((one, at) => itemOf(one, label, at, there.length));
  const countdown = `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
  const onItsWay = sending.files.map(({ id, file, type, state, canRetry }): FileUploadItem => ({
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
        onRemove={(id) => {
          setToRemove({ id, name: added.find((one) => one.id === id)?.name ?? '' });
          setRemoval({ isPending: false });
          setAsking(true);
        }}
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
                if (toRemove === undefined) return;
                setRemoval({ isPending: true });
                client.documentRemove({ params: { documentId: toRemove.id } }).then(
                  (after) => {
                    keep(after);
                    setRemoval({ isPending: false });
                    close();
                  },
                  (error: unknown) => {
                    const { message } = toUiError(error, client.documentRemove.route);
                    setRemoval({ isPending: false, error: message });
                    // It may be gone all the same, by this press or in another tab.
                    void readAgain();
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

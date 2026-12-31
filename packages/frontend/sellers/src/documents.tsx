import { toUiError } from '@beautinique/frontend-api-client';
import {
  Button,
  FileUpload,
  Link,
  formatFileSize,
  type FileUploadItem,
  type FileUploadType,
} from '@beautinique/frontend-components';
import {
  SELLER_DOCUMENT_MAX_BYTES,
  SELLER_DOCUMENT_TYPES,
  type SellerDocument,
  type SellerDocumentKind,
  type SellerDocumentType,
} from '@beautinique/shared-contracts';
import { useEffect, useState } from 'react';

import { dayOf } from './words.ts';

// The documents of an application (D-552 rule 8), as a list to read. Each opens with a link that is
// asked for with the press and lives 5 minutes.

const TYPE: Readonly<Record<SellerDocumentType, Omit<FileUploadType, 'id' | 'maxBytes'>>> =
  Object.freeze({
    pdf: { name: 'PDF', mime: 'application/pdf', extensions: ['.pdf'] },
    jpeg: { name: 'JPEG', mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
    png: { name: 'PNG', mime: 'image/png', extensions: ['.png'] },
    webp: { name: 'WebP', mime: 'image/webp', extensions: ['.webp'] },
  });

/** The types that a document may be, for a field of files. */
export const DOCUMENT_TYPES: readonly FileUploadType[] = SELLER_DOCUMENT_TYPES.map((id) => ({
  id,
  maxBytes: SELLER_DOCUMENT_MAX_BYTES[id],
  ...TYPE[id],
}));

export const isImage = (type: SellerDocumentType): boolean => type !== 'pdf';

/** "PDF, 1.2 MB": a file's own name is never kept. */
export const documentWords = ({ type, bytes }: Pick<SellerDocument, 'type' | 'bytes'>): string =>
  `${TYPE[type].name}, ${formatFileSize(bytes)}`;

/** The documents of a kind, and of a state for a certificate of GST. */
export const documentsOf = (
  documents: readonly SellerDocument[],
  kind: SellerDocumentKind,
  stateCode: number | null = null,
): SellerDocument[] => documents.filter((one) => one.kind === kind && one.stateCode === stateCode);

/** Asks for a link to a document, good for a few minutes. */
export type OpenDocument = (document: SellerDocument) => Promise<{ url: string }>;

/** The link is gone from the page a little before the server stops taking it. */
const LINK_MS = 4.5 * 60_000;

/**
 * Opens a document: an image in a tab of its own, a PDF as a download. Its link is asked for with
 * the press, and stays as a link for a browser that opened none.
 */
export function ViewDocument({
  document,
  name,
  open,
}: {
  document: SellerDocument;
  /** What the button and the link are of, for a screen reader. */
  name: string;
  open: OpenDocument;
}) {
  const [state, setState] = useState<{ url?: string; error?: string; isPending?: boolean }>({});
  const act = isImage(document.type) ? 'View' : 'Download';
  useEffect(() => {
    if (state.url === undefined) return;
    const timer = window.setTimeout(() => {
      setState({});
    }, LINK_MS);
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
          open(document).then(
            ({ url }) => {
              window.open(url, '_blank', 'noopener,noreferrer');
              setState({ url });
            },
            (error: unknown) => {
              setState({ error: toUiError(error).message });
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

/** A document as a row of a field of files; numbered where there is more than one. */
export function documentItem(
  document: SellerDocument,
  { label, at, of, open }: { label: string; at: number; of: number; open?: OpenDocument },
): FileUploadItem {
  const words = documentWords(document);
  const name = of > 1 ? `${String(at + 1)}. ${words}` : words;
  return {
    id: document.id,
    name,
    detail: `Added ${dayOf(document.addedAt)}`,
    isImage: isImage(document.type),
    state: { kind: 'added' },
    ...(open === undefined
      ? {}
      : {
          actions: <ViewDocument document={document} name={`${label}: ${name}`} open={open} />,
        }),
  };
}

export interface DocumentListProps {
  label: string;
  documents: readonly SellerDocument[];
  /** Asks for the link to one; without it a document is named and does not open. */
  open?: OpenDocument;
}

/** Documents to read only: once an application is sent or approved, and for the staff. */
export function DocumentList({ label, documents, open }: DocumentListProps) {
  return (
    <FileUpload
      label={label}
      types={DOCUMENT_TYPES}
      files={documents.map((one, at) =>
        documentItem(one, {
          label,
          at,
          of: documents.length,
          ...(open === undefined ? {} : { open }),
        }),
      )}
      maxFiles={Math.max(1, documents.length)}
      isReadOnly
      onChoose={() => undefined}
      onCancel={() => undefined}
      onRetry={() => undefined}
    />
  );
}

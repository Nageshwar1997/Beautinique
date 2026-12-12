// The `local` provider's reading of a signed form (RFC 7578, multipart/form-data): media's own few
// lines, in one pass over the body, with no dependency (D-495 rule 6).

/** One part of a form: a field (`filename` null) or a file. */
export interface FormPart {
  name: string;
  filename: string | null;
  body: Buffer;
}

/** The most parts one form may have: the provider's fields and its file. */
export const MAX_FORM_PARTS = 32;

const CRLF = Buffer.from('\r\n');
const HEADERS_END = Buffer.from('\r\n\r\n');
const DASH = 0x2d;

/** The boundary of a `multipart/form-data` type; `undefined` for any other type. */
export function boundaryOf(contentType: string): string | undefined {
  const match =
    /^multipart\/form-data\s*;(?:[^;]*;)*\s*boundary=(?:"([^"]{1,70})"|([^\s;"]{1,70}))/i.exec(
      contentType,
    );
  return match?.[1] ?? match?.[2];
}

function partOf(headerText: string, body: Buffer): FormPart {
  let disposition: string | undefined;
  for (const line of headerText.split('\r\n')) {
    const colon = line.indexOf(':');
    if (colon > 0 && line.slice(0, colon).trim().toLowerCase() === 'content-disposition') {
      disposition = line.slice(colon + 1).trim();
    }
  }
  if (disposition === undefined || !/^form-data\s*(;|$)/i.test(disposition)) {
    throw new RangeError('A part has no form-data disposition.');
  }
  const name = /;\s*name="([^"]*)"/i.exec(disposition)?.[1];
  if (name === undefined || name === '') throw new RangeError('A part has no name.');
  const filename = /;\s*filename="([^"]*)"/i.exec(disposition)?.[1] ?? null;
  return { name, filename, body };
}

/**
 * The parts of a multipart/form-data body, in their order. A body that does not follow the
 * format (no first boundary, a part with no headers or no name, no closing boundary, too many
 * parts) is a `RangeError`.
 */
export function parseMultipart(body: Buffer, boundary: string): FormPart[] {
  const delimiter = Buffer.from(`--${boundary}`);
  const between = Buffer.concat([CRLF, delimiter]);
  const parts: FormPart[] = [];
  let at = body.indexOf(delimiter);
  if (at < 0) throw new RangeError('The body has no boundary.');
  at += delimiter.length;
  for (;;) {
    if (body[at] === DASH && body[at + 1] === DASH) return parts;
    if (body.compare(CRLF, 0, 2, at, at + 2) !== 0)
      throw new RangeError('A boundary is not ended.');
    const headersEnd = body.indexOf(HEADERS_END, at + 2);
    if (headersEnd < 0) throw new RangeError('A part has no headers.');
    const next = body.indexOf(between, headersEnd + HEADERS_END.length);
    if (next < 0) throw new RangeError('The body has no closing boundary.');
    parts.push(
      partOf(
        body.subarray(at + 2, headersEnd).toString('utf8'),
        body.subarray(headersEnd + HEADERS_END.length, next),
      ),
    );
    if (parts.length > MAX_FORM_PARTS) throw new RangeError('The form has too many parts.');
    at = next + between.length;
  }
}

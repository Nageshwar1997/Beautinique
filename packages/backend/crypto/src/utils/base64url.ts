// Base64url without padding, the encoding of every part of this package's text forms.

export function toBase64url(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64url');
}

/**
 * The bytes of a base64url text, or `undefined` when it is not one. Node's own decoder skips what
 * it does not know and takes padding, so a text is taken only when it encodes back to itself: the
 * encoder writes only the alphabet and no padding, so one value has one text, and a changed
 * character is never ignored.
 */
export function fromBase64url(text: string): Buffer | undefined {
  const bytes = Buffer.from(text, 'base64url');
  return bytes.toString('base64url') === text ? bytes : undefined;
}

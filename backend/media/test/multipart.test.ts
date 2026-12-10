import { describe, expect, test } from 'vitest';

import { boundaryOf, MAX_FORM_PARTS, parseMultipart } from '../src/local/multipart.ts';

// A form as a browser sends it: undici's own multipart body and its type.
async function sent(form: FormData) {
  const request = new Request('http://127.0.0.1/upload', { method: 'POST', body: form });
  const type = request.headers.get('content-type') ?? '';
  return { type, body: Buffer.from(await request.arrayBuffer()) };
}

describe('the reading of a signed form (RFC 7578)', () => {
  test('its fields and its file come back as they were sent, bytes and all', async () => {
    // The file holds what a boundary looks like, and line ends, which must not cut it.
    const file = Buffer.concat([Buffer.from('\r\n--x\r\n\r\n--'), Buffer.from([0, 255, 13, 10])]);
    const form = new FormData();
    form.append('public_id', 'abc');
    form.append('folder', 'products');
    form.append('file', new Blob([file]), 'photo.png');
    const { type, body } = await sent(form);
    const boundary = boundaryOf(type);
    expect(boundary).toBeDefined();
    const parts = parseMultipart(body, boundary ?? '');
    expect(parts.map(({ name, filename }) => [name, filename])).toEqual([
      ['public_id', null],
      ['folder', null],
      ['file', 'photo.png'],
    ]);
    expect(parts[1]?.body.toString('utf8')).toBe('products');
    expect(parts[2]?.body.equals(file)).toBe(true);
  });

  test('the boundary of a multipart type only, quoted or not', () => {
    expect(boundaryOf('multipart/form-data; boundary=abc123')).toBe('abc123');
    expect(boundaryOf('multipart/form-data; charset=utf-8; boundary="a b"')).toBe('a b');
    expect(boundaryOf('application/json')).toBeUndefined();
    expect(boundaryOf('multipart/form-data')).toBeUndefined();
  });

  test('a body that does not follow the format is refused', () => {
    const of = (text: string) => Buffer.from(text.replaceAll('\n', '\r\n'));
    const part = '--b\nContent-Disposition: form-data; name="a"\n\n1\n';
    expect(parseMultipart(of(`${part}--b--\n`), 'b')).toHaveLength(1);
    expect(() => parseMultipart(of('no boundary here'), 'b')).toThrow(/no boundary/);
    expect(() => parseMultipart(of(part), 'b')).toThrow(/no closing boundary/);
    expect(() => parseMultipart(of('--bX\n'), 'b')).toThrow(/not ended/);
    expect(() => parseMultipart(of('--b\nContent-Type: text/plain\n\n1\n--b--'), 'b')).toThrow(
      /no form-data disposition/,
    );
    expect(() =>
      parseMultipart(of('--b\nContent-Disposition: form-data\n\n1\n--b--'), 'b'),
    ).toThrow(/no name/);
    expect(() => parseMultipart(of(`${part.repeat(MAX_FORM_PARTS + 1)}--b--`), 'b')).toThrow(
      /too many parts/,
    );
  });
});

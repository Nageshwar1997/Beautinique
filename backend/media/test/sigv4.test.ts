import { describe, expect, test } from 'vitest';

import {
  amzDate,
  canonicalQuery,
  EMPTY_SHA256,
  presignQuery,
  sha256Hex,
  signHeaders,
  uriEncode,
} from '../src/s3/sigv4.ts';

// The examples of AWS's own S3 documentation ("Signature Calculations for the Authorization Header"
// and "Authenticating Requests: Using Query Parameters"): their key, time, bucket and signatures.
const credentials = {
  keyId: 'AKIAIOSFODNN7EXAMPLE',
  secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};
const example = {
  host: 'examplebucket.s3.amazonaws.com',
  region: 'us-east-1',
  now: new Date('2013-05-24T00:00:00.000Z'),
  credentials,
};
const signatureOf = (headers: Record<string, string>) =>
  /Signature=([0-9a-f]{64})$/.exec(headers['authorization'] ?? '')?.[1];

describe('the signature of a call (AWS examples)', () => {
  test('GET an object with a range', () => {
    const headers = signHeaders({
      ...example,
      method: 'GET',
      path: '/test.txt',
      headers: { range: 'bytes=0-9' },
      payloadHash: EMPTY_SHA256,
    });
    expect(signatureOf(headers)).toBe(
      'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
    expect(headers['authorization']).toContain(
      'Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, ' +
        'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,',
    );
    expect(headers['x-amz-date']).toBe('20130524T000000Z');
    expect(headers).not.toHaveProperty('host');
  });

  test('PUT an object, its key with a `$` and its body hashed', () => {
    const body = 'Welcome to Amazon S3.';
    const headers = signHeaders({
      ...example,
      method: 'PUT',
      path: `/${uriEncode('test$file.text', { path: true })}`,
      headers: {
        date: 'Fri, 24 May 2013 00:00:00 GMT',
        'x-amz-storage-class': 'REDUCED_REDUNDANCY',
      },
      payloadHash: sha256Hex(body),
    });
    expect(sha256Hex(body)).toBe(
      '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072',
    );
    expect(signatureOf(headers)).toBe(
      '98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd',
    );
  });

  test('GET a bucket sub-resource, a query name with no value', () => {
    const headers = signHeaders({
      ...example,
      method: 'GET',
      path: '/',
      query: { lifecycle: '' },
      payloadHash: EMPTY_SHA256,
    });
    expect(signatureOf(headers)).toBe(
      'fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543',
    );
  });

  test('list a bucket, the query in the order of its names', () => {
    const headers = signHeaders({
      ...example,
      method: 'GET',
      path: '/',
      query: { prefix: 'J', 'max-keys': '2' },
      payloadHash: EMPTY_SHA256,
    });
    expect(signatureOf(headers)).toBe(
      '34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7',
    );
  });
});

describe('a presigned URL (AWS example)', () => {
  test('GET an object for a day', () => {
    const query = presignQuery({
      ...example,
      method: 'GET',
      path: '/test.txt',
      expiresInSeconds: 86_400,
    });
    expect(query).toBe(
      'X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  test('the signed headers and the extra query are part of what is signed', () => {
    const plain = presignQuery({ ...example, method: 'PUT', path: '/a', expiresInSeconds: 600 });
    const typed = presignQuery({
      ...example,
      method: 'PUT',
      path: '/a',
      headers: { 'Content-Type': 'image/png', 'content-length': '9' },
      expiresInSeconds: 600,
    });
    expect(typed).toContain('X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost');
    expect(typed.slice(-64)).not.toBe(plain.slice(-64));
    const inline = presignQuery({
      ...example,
      method: 'GET',
      path: '/a',
      query: { 'response-content-disposition': 'inline' },
      expiresInSeconds: 300,
    });
    expect(inline.startsWith('X-Amz-Algorithm=')).toBe(true);
    expect(inline).toContain('&response-content-disposition=inline&');
  });
});

describe('the encodings', () => {
  test('RFC 3986: only unreserved characters stay; a path keeps its slashes', () => {
    expect(uriEncode("a b+c/d*e!f'(g)~h.i_j-k")).toBe('a%20b%2Bc%2Fd%2Ae%21f%27%28g%29~h.i_j-k');
    expect(uriEncode('folder/key name', { path: true })).toBe('folder/key%20name');
    expect(uriEncode('é')).toBe('%C3%A9');
  });

  test('the query sorts by name, then by value; the time has no separators', () => {
    expect(canonicalQuery({ b: '2', a: '1', 'a b': 'x y' })).toBe('a=1&a%20b=x%20y&b=2');
    expect(amzDate(new Date('2026-12-10T04:05:06.789Z'))).toBe('20261210T040506Z');
  });
});

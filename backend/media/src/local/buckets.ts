import { contentMd5, s3Failure, type S3Client } from '../s3/client.ts';

/** The laptop's buckets on the local S3 container (D-495 rule 3), from the one in the env. */
export interface LocalBuckets {
  /** The private files: the container's own bucket. */
  private: string;
  /** The files under a legal hold. */
  hold: string;
  /** The `local` provider's public images. */
  public: string;
}

export function localBucketsOf(bucket: string): LocalBuckets {
  return { private: bucket, hold: `${bucket}-hold`, public: `${bucket}-public` };
}

// The browser sends a private file straight to its presigned PUT URL and reads it from a presigned
// GET (B2's path, ST-4); the held files are the server's only. The container answers any origin,
// since it listens on 127.0.0.1 only and each URL is signed.
const BROWSER_CORS = new TextEncoder().encode(
  '<CORSConfiguration><CORSRule>' +
    '<AllowedOrigin>*</AllowedOrigin><AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod>' +
    '<AllowedHeader>*</AllowedHeader><MaxAgeSeconds>600</MaxAgeSeconds>' +
    '</CORSRule></CORSConfiguration>',
);

async function ensureBucket(client: S3Client, bucket: string): Promise<void> {
  const found = await client.send({ method: 'HEAD', bucket });
  if (found.status === 200) return;
  if (found.status !== 404) throw s3Failure(`HEAD of the bucket ${bucket}`, found);
  const made = await client.send({ method: 'PUT', bucket });
  // A start beside another one may have made it first.
  if (made.status !== 200 && made.status !== 409) throw s3Failure(`the bucket ${bucket}`, made);
}

/**
 * At the start of media on the laptop: the container makes its own bucket at its first start, and
 * media makes the other two, and lets the browser upload to the private one. Each step can run
 * again.
 */
export async function prepareLocalBuckets(client: S3Client, buckets: LocalBuckets): Promise<void> {
  for (const bucket of [buckets.private, buckets.hold, buckets.public]) {
    await ensureBucket(client, bucket);
  }
  const answer = await client.send({
    method: 'PUT',
    bucket: buckets.private,
    query: { cors: '' },
    headers: { 'content-md5': contentMd5(BROWSER_CORS), 'content-type': 'application/xml' },
    body: BROWSER_CORS,
  });
  if (answer.status !== 200) throw s3Failure(`the CORS of ${buckets.private}`, answer);
}

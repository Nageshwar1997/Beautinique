import { createHash } from 'node:crypto';

/** The digests Cloudinary takes for a signed call; media signs with SHA-256 (D-495 rule 6). */
export type CloudinaryDigest = 'sha1' | 'sha256';

/**
 * The signature of an Upload API call (Cloudinary's "authentication signatures"): every field
 * except `file`, `cloud_name`, `resource_type` and `api_key`, as `name=value` sorted by name and
 * joined with `&`, then the API secret with no separator, as the digest's hex.
 */
export function callSignature(
  params: Readonly<Record<string, string>>,
  secret: string,
  digest: CloudinaryDigest,
): string {
  const text = Object.keys(params)
    .sort()
    .map((name) => `${name}=${params[name] ?? ''}`)
    .join('&');
  return createHash(digest)
    .update(text + secret)
    .digest('hex');
}

/**
 * The signature of a delivery URL (Cloudinary's "delivery URL signatures"): the URL's path after
 * the signature (transformation, then public id), then the API secret, SHA-1, URL-safe base64, its
 * first 8 characters. Strict transformations take a signed URL's transformation and refuse any
 * other (SR-096).
 */
export function deliverySignature(path: string, secret: string): string {
  return createHash('sha1')
    .update(path + secret)
    .digest('base64url')
    .slice(0, 8);
}

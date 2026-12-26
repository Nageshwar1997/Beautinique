import {
  MediaError,
  type ImageType,
  type ListedAsset,
  type MediaProvider,
  type ProviderAsset,
} from '@beautinique/backend-media';
import type { Clock } from '@beautinique/shared-clock';

import { callSignature, deliverySignature } from './sign.ts';
import {
  CLOUDINARY_FORMATS,
  CLOUDINARY_TRANSFORMATIONS,
  INCOMING_TRANSFORMATION,
} from './transformations.ts';

/** How long one call to Cloudinary may take before it counts as down. */
export const CLOUDINARY_TIMEOUT_MS = 15_000;

/** Cloudinary's API, where uploads and its Admin API go. */
export const CLOUDINARY_API = 'https://api.cloudinary.com';

/** Cloudinary's delivery address of the images. */
export const CLOUDINARY_DELIVERY = 'https://res.cloudinary.com';

/** How long a signature of an Upload API call stays good from its timestamp, by Cloudinary. */
export const SIGNATURE_WINDOW_SECONDS = 3600;

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

export interface CloudinaryKeys {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface CloudinaryProviderOptions extends CloudinaryKeys {
  clock: Clock;
  timeoutMs?: number;
  /** Cloudinary's addresses; tests give a server of their own. */
  apiBase?: string;
  deliveryBase?: string;
}

/** A resource in Cloudinary's Admin API answer: only the fields media reads. */
interface Resource {
  public_id?: unknown;
  asset_folder?: unknown;
  format?: unknown;
  bytes?: unknown;
  created_at?: unknown;
}

const TYPE_OF_FORMAT: ReadonlyMap<string, ImageType> = new Map([
  ...Object.entries(CLOUDINARY_FORMATS).map(
    ([type, format]) => [format, type as ImageType] as const,
  ),
  ['jpeg', 'jpeg'],
]);

/** An Admin API resource as media's `ProviderAsset`; anything else in it is a broken answer. */
function assetOf(resource: Resource): ProviderAsset {
  const {
    public_id: publicId,
    asset_folder: folder,
    format,
    bytes,
    created_at: created,
  } = resource;
  if (
    typeof publicId !== 'string' ||
    typeof format !== 'string' ||
    typeof bytes !== 'number' ||
    typeof created !== 'string'
  ) {
    throw new Error('Cloudinary answered a resource without its id, format, size or time.');
  }
  const type = TYPE_OF_FORMAT.get(format);
  // `allowed_formats` let only these in; another format means the upload did not come through media.
  if (type === undefined) {
    throw new Error(
      `Cloudinary keeps ${publicId} as ${format}, which is not an image type of media.`,
    );
  }
  return {
    publicId,
    folder: typeof folder === 'string' ? folder : '',
    type,
    bytes,
    createdAt: new Date(created),
  };
}

/** A listed resource, of any format or none: one that did not come through media is there to be found. */
function listedOf({ public_id: publicId }: Resource): ListedAsset {
  if (typeof publicId !== 'string') throw new Error('Cloudinary listed a resource without its id.');
  return { publicId };
}

/** Cloudinary's own words on an error (`{ error: { message } }`), never a key or the URL. */
function errorMessageOf(body: unknown): string {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const { error } = body;
    if (typeof error === 'object' && error !== null && 'message' in error) {
      const { message } = error;
      if (typeof message === 'string') return message.slice(0, 200);
    }
  }
  return 'no message';
}

/**
 * The public and review images on Cloudinary (D-284, D-420, SR-096), on media's own small code
 * (D-495 rule 6): signed uploads with SHA-256, the Admin API with HTTP Basic, and delivery URLs
 * signed for named transformations only. The secret never leaves this process: it is in no field,
 * URL or message.
 */
export function createCloudinaryProvider(options: CloudinaryProviderOptions): MediaProvider {
  const { cloudName, apiKey, apiSecret, clock, timeoutMs = CLOUDINARY_TIMEOUT_MS } = options;
  const api = `${options.apiBase ?? CLOUDINARY_API}/v1_1/${encodeURIComponent(cloudName)}`;
  const delivery = `${options.deliveryBase ?? CLOUDINARY_DELIVERY}/${encodeURIComponent(cloudName)}`;
  const basic = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;

  /** One call to Cloudinary: JSON back, or `unavailable` when it is down or out of its limit. */
  const call = async (
    what: string,
    url: string,
    init: RequestInit,
  ): Promise<{ status: number; body: unknown }> => {
    let response: Response;
    let text: string;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      text = await response.text();
    } catch {
      throw new MediaError('unavailable', 'Cloudinary did not answer.');
    }
    // 420 and 429: the Admin API's hourly limit (500 an hour on the free plan).
    if (response.status >= 500 || response.status === 420 || response.status === 429) {
      throw new MediaError('unavailable', `Cloudinary answered ${String(response.status)}.`);
    }
    let body: unknown;
    try {
      body = text === '' ? null : JSON.parse(text);
    } catch {
      throw new Error(`Cloudinary ${what} answered ${String(response.status)} without JSON.`);
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Cloudinary refused media's keys at ${what} (${String(response.status)}).`);
    }
    return { status: response.status, body };
  };

  /** A signed Upload API call's fields: the params, the API key and the SHA-256 signature. */
  const signed = (params: Record<string, string>): Record<string, string> => ({
    ...params,
    api_key: apiKey,
    signature: callSignature(params, apiSecret, 'sha256'),
  });

  return {
    signUpload({ publicId, folder, types, expiresAt }) {
      return Promise.resolve().then(() => {
        if (types.length === 0) throw new RangeError('An upload takes at least one image type.');
        // Cloudinary keeps a signature good for an hour from its timestamp, so the timestamp is
        // set back to end it at `expiresAt` (SR-096).
        const timestamp = Math.floor(expiresAt.getTime() / 1000) - SIGNATURE_WINDOW_SECONDS;
        const fields = signed({
          allowed_formats: types.map((type) => CLOUDINARY_FORMATS[type]).join(','),
          asset_folder: folder,
          overwrite: 'false',
          public_id: publicId,
          timestamp: String(timestamp),
          transformation: INCOMING_TRANSFORMATION,
          type: 'upload',
        });
        return { url: `${api}/image/upload`, fields, expiresAt };
      });
    },

    async getAsset(publicId) {
      const { status, body } = await call(
        'the asset',
        `${api}/resources/image/upload/${encodeURIComponent(publicId)}`,
        { headers: { authorization: basic } },
      );
      if (status === 404) return null;
      if (status !== 200) {
        throw new Error(
          `Cloudinary the asset answered ${String(status)}: ${errorMessageOf(body)}.`,
        );
      }
      return assetOf(body as Resource);
    },

    deliveryUrl(publicId, transformation) {
      const form = CLOUDINARY_TRANSFORMATIONS.get(transformation);
      if (form === undefined) {
        throw new RangeError(`${transformation} is not a named transformation.`);
      }
      const path = `${form}/${publicId}`;
      return `${delivery}/image/upload/s--${deliverySignature(path, apiSecret)}--/${path}`;
    },

    async remove(publicId) {
      const fields = signed({
        invalidate: 'true',
        public_id: publicId,
        timestamp: String(Math.floor(clock.now().getTime() / 1000)),
        type: 'upload',
      });
      const { status, body } = await call('the removal', `${api}/image/destroy`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
      });
      const result = (body as { result?: unknown } | null)?.result;
      // A file that is already gone is removed as well.
      if (status === 200 && (result === 'ok' || result === 'not found')) return;
      throw new Error(
        `Cloudinary the removal answered ${String(status)}: ${errorMessageOf(body)}.`,
      );
    },

    async list({ folder, cursor = null, limit = DEFAULT_LIMIT }) {
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
        throw new RangeError(`limit must be a whole number from 1 to ${String(MAX_LIMIT)}.`);
      }
      const query = new URLSearchParams({ asset_folder: folder, max_results: String(limit) });
      if (cursor !== null) query.set('next_cursor', cursor);
      const { status, body } = await call(
        'the list',
        `${api}/resources/by_asset_folder?${query.toString()}`,
        { headers: { authorization: basic } },
      );
      if (status !== 200) {
        throw new Error(`Cloudinary the list answered ${String(status)}: ${errorMessageOf(body)}.`);
      }
      const { resources, next_cursor: next } = body as {
        resources?: unknown;
        next_cursor?: unknown;
      };
      if (!Array.isArray(resources))
        throw new Error('Cloudinary answered a list without resources.');
      return {
        items: resources.map((resource) => listedOf(resource as Resource)),
        next: typeof next === 'string' && next !== '' ? next : null,
      };
    },

    // No notification route in R1 (D-495 rule 5): no notification is taken as Cloudinary's.
    verifyNotification() {
      return false;
    },
  };
}

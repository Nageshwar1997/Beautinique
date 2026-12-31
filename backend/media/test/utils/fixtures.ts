import type { JobQueues } from '@beautinique/backend-events';
import {
  createFacadeClient,
  inProcessTransport,
  type FacadeResolver,
} from '@beautinique/backend-server-kit';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { defineMediaPurpose, type MediaPurpose } from '@beautinique/shared-contracts';
import sharp from 'sharp';

/** A logger that keeps what it was told, for the tests to read. */
export function memoryLogger() {
  const lines: { level: string; fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  const at = (level: string) => (fields: Readonly<Record<string, unknown>>, message: string) => {
    lines.push({ level, fields, message });
  };
  return { lines, error: at('error'), warn: at('warn'), info: at('info') };
}

/**
 * Notify's facade in the process: it keeps the alerts raised, each checked by notify's own schema
 * (`down` makes every one fail, as when notify does not answer).
 */
export function notifyFake() {
  const raised: { kind: string; service: string; key?: string | undefined; details?: unknown }[] =
    [];
  const state = { down: false };
  const client = createFacadeClient(
    notifyFacade,
    inProcessTransport(notifyFacade, {
      sendCode: () => Promise.resolve(null),
      sendSecurity: () => Promise.resolve(null),
      forgetPush: () => Promise.resolve(null),
      raiseAlert: (input) => {
        if (state.down) return Promise.reject(new Error('notify is down'));
        raised.push(input);
        return Promise.resolve(null);
      },
      resolveAlert: () => Promise.resolve(null),
    }),
  );
  const facades = (() => client) as unknown as FacadeResolver;
  return { raised, state, facades };
}

/** The tests' purposes: one of each kind the module plans (TASK 06 §3). */
export const productImage: MediaPurpose = defineMediaPurpose({
  name: 'catalog.product_image',
  owner: 'catalog',
  visibility: 'public',
  types: ['jpeg', 'png', 'webp'],
  folder: 'products',
  dayLimit: 'seller_catalog',
});

export const sellerDocument: MediaPurpose = defineMediaPurpose({
  name: 'catalog.seller_document',
  owner: 'catalog',
  visibility: 'private',
  types: ['jpeg', 'png', 'pdf'],
  folder: 'seller-documents',
  dayLimit: 'common',
});

export const claimVideo: MediaPurpose = defineMediaPurpose({
  name: 'support.claim_video',
  owner: 'support',
  visibility: 'private',
  types: ['mp4', 'mov'],
  maxBytes: 64,
  folder: 'claim-videos',
  dayLimit: 'common',
});

export const PURPOSES: readonly MediaPurpose[] = [productImage, sellerDocument, claimVideo];

const bytesOf = (head: readonly number[], size: number): Uint8Array => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};

/** A file of each type, by its first bytes (what `detectFileType` reads). */
export const files = {
  jpeg: (size = 64) => bytesOf([0xff, 0xd8, 0xff, 0xe0], size),
  png: (size = 64) => bytesOf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], size),
  webp: (size = 64) =>
    bytesOf(
      [...new TextEncoder().encode('RIFF'), 0, 0, 0, 0, ...new TextEncoder().encode('WEBP')],
      size,
    ),
  pdf: (size = 64) => bytesOf([...new TextEncoder().encode('%PDF-1.7\n')], size),
  mp4: (size = 64) => bytesOf([0, 0, 0, 0x18, ...new TextEncoder().encode('ftypisom')], size),
  /** HTML with an image's name: never a file the service keeps (AC-MEDIA-1). */
  html: (size = 64) => bytesOf([...new TextEncoder().encode('<html><body>x</body>')], size),
};

/**
 * Job queues that run a job at once, in the call that queues it: the service's encode is seen
 * without Valkey. The real queues are in the laptop adapters' test.
 */
export function inlineJobs(): JobQueues & { readonly ran: string[]; down: boolean } {
  const ran: string[] = [];
  const jobs: JobQueues & { readonly ran: string[]; down: boolean } = {
    ran,
    /** Valkey is down: nothing is queued. */
    down: false,
    service(_service, { db, kinds }) {
      return {
        async enqueue(kind, recordId) {
          if (jobs.down) throw new Error('Valkey is down.');
          ran.push(`${kind.name}.${recordId}`);
          await kind.run(recordId, { db });
        },
        async requeuePending() {
          let count = 0;
          for (const kind of kinds) {
            for (const recordId of await kind.pending(db, 500)) {
              ran.push(`${kind.name}.${recordId}`);
              await kind.run(recordId, { db });
              count += 1;
            }
          }
          return count;
        },
      };
    },
    startWorkers() {},
    holdHeavy() {},
    depths: () => Promise.resolve({}),
    close: () => Promise.resolve(),
  };
  return jobs;
}

/** A photo as a phone sends it: 40 by 20, turned by its EXIF orientation, with a place in it. */
export async function phonePhoto(format: 'jpeg' | 'png' | 'webp'): Promise<Uint8Array> {
  const image = sharp({
    create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: 'PhoneMaker', Copyright: 'Someone' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '19/1 4/1 0/1' },
    });
  return new Uint8Array(await image.toFormat(format).toBuffer());
}

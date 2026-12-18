// The media service's side of the contracts (docs/tasks/06-media/TASK.md, D-495): its errors, the
// upload's day limits, and the purposes of a file. Each owner service gives its purposes with
// `defineMediaPurpose` in its own contract file and joins them in `MEDIA_PURPOSES`; media takes an
// upload only for a purpose of that list, and only for the service that owns it.
import { int } from 'zod';

import { defineAuditActions } from '../audit.ts';
import type { Service } from '../constants/services.ts';
import { SERVICES } from '../constants/services.ts';
import { defineErrors } from '../error-codes.ts';
import { defineKillSwitch } from '../kill-switch.ts';
import { definePermission } from '../permission.ts';
import { defineSetting } from '../setting.ts';

/** Media's own answers (D-495): a type or size the purpose does not take, a full day, a file not ready. */
export const mediaErrors = defineErrors('media', {
  /** The owner's kill switch of uploads is on (SR-009, D-521): no new upload starts. */
  UPLOADS_PAUSED: 503,
  /** The purpose does not take this file type, or the file's bytes are of another type (SR-061). */
  TYPE_NOT_ALLOWED: 422,
  /** Larger than the purpose or the type takes (SR-061). */
  TOO_LARGE: 413,
  /** The account's uploads of the day are used up (SR-008, D-495 rule 4). */
  DAY_LIMIT: 429,
  /** The file is not there yet, or not `ready` (docs/ARCHITECTURE.md §7 rule 1, AC-MEDIA-3). */
  NOT_READY: 409,
  /** The signed upload ran out before the file came (SR-061). */
  UPLOAD_EXPIRED: 409,
});

/** Media's kill switches (SR-009, D-521): uploads, in every app. */
export const mediaKillSwitches = Object.freeze({
  uploads: defineKillSwitch({
    key: 'media.uploads',
    title: 'Uploads',
    message: 'Uploads are paused right now.',
    description:
      'No new upload starts in any app: photos, documents and videos. Files already up stay.',
    code: 'MEDIA_UPLOADS_PAUSED',
  }),
});

/**
 * Changing media's settings from Master (SR-043, D-522): the upload's day limits and the weekly
 * match's most. With a fresh step-up, never a sub-role's.
 */
const settingsChange = definePermission({
  name: 'media.settings.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

export const mediaPermissions = Object.freeze({ settingsChange });

/** The actions of media that audit keeps (D-486 rule 4): its kill switches and its settings. */
export const mediaAuditActions = defineAuditActions('media', {
  'killSwitch.changed': {
    description: 'A kill switch of media was turned on or off from Master.',
    shown: ['on'],
  },
  'setting.changed': {
    description: 'A setting of media was changed from Master, with the reason.',
    shown: ['value', 'usesDefault'],
  },
});

/** The file types a purpose may take (SR-061): the same names as `backend-media`'s `FileType`. */
export const MEDIA_FILE_TYPES = ['jpeg', 'png', 'webp', 'pdf', 'mp4', 'mov'] as const;
export type MediaFileType = (typeof MEDIA_FILE_TYPES)[number];

const IMAGE_FILE_TYPES: ReadonlySet<MediaFileType> = new Set(['jpeg', 'png', 'webp']);

/** Where a file lives: the media provider (public and review images) or the private storage (D-420). */
export const MEDIA_VISIBILITIES = ['public', 'private'] as const;
export type MediaVisibility = (typeof MEDIA_VISIBILITIES)[number];

/** Which day limit an upload counts in (D-495 rule 4): the common one, or a seller's catalog's. */
export const MEDIA_DAY_LIMITS = ['common', 'seller_catalog'] as const;
export type MediaDayLimit = (typeof MEDIA_DAY_LIMITS)[number];

/** What one purpose of a file is: whose it is, where it lives, what it takes, and which day limit. */
export interface MediaPurpose {
  /** `<owner service>.<thing>`, like `catalog.product_image`. */
  readonly name: string;
  readonly owner: Service;
  readonly visibility: MediaVisibility;
  readonly types: readonly MediaFileType[];
  /** Lower than the type's own limit, when the purpose wants smaller files; the type's otherwise. */
  readonly maxBytes?: number;
  /** The provider's folder or the storage's key prefix: one purpose, one folder. */
  readonly folder: string;
  readonly dayLimit: MediaDayLimit;
}

const PURPOSE_NAME = /^([a-z]+)\.[a-z][a-z0-9_]{1,40}$/;
const FOLDER = /^[a-z][a-z0-9-]{1,40}$/;

/**
 * One purpose, checked as it is made: the name starts with its owner, a public file is an image (the
 * media provider takes only images, SR-096; so a video, a claim's, is private, D-106), and a smaller
 * limit is a whole number of bytes.
 */
export function defineMediaPurpose(purpose: MediaPurpose): MediaPurpose {
  const owner = PURPOSE_NAME.exec(purpose.name)?.[1];
  if (owner !== purpose.owner) {
    throw new RangeError(`The media purpose ${purpose.name} must be <${purpose.owner}>.<thing>.`);
  }
  if (!SERVICES.includes(purpose.owner)) {
    throw new RangeError(`The owner of ${purpose.name} is not a service of the list.`);
  }
  if (!FOLDER.test(purpose.folder)) {
    throw new RangeError(`The folder of ${purpose.name} must be small letters, digits and -.`);
  }
  if (purpose.types.length === 0 || new Set(purpose.types).size !== purpose.types.length) {
    throw new RangeError(`The types of ${purpose.name} must be one or more, each once.`);
  }
  if (
    purpose.visibility === 'public' &&
    purpose.types.some((type) => !IMAGE_FILE_TYPES.has(type))
  ) {
    throw new RangeError(`The public purpose ${purpose.name} takes images only (SR-096).`);
  }
  // The seller's catalog limit is for a seller's product images, which are public (D-495 rule 4).
  if (purpose.dayLimit === 'seller_catalog' && purpose.visibility !== 'public') {
    throw new RangeError(
      `Only a public purpose counts in the seller's catalog limit: ${purpose.name}.`,
    );
  }
  if (
    purpose.maxBytes !== undefined &&
    (!Number.isSafeInteger(purpose.maxBytes) || purpose.maxBytes < 1)
  ) {
    throw new RangeError(`The maxBytes of ${purpose.name} must be a whole number of bytes.`);
  }
  return Object.freeze({ ...purpose, types: Object.freeze([...purpose.types]) });
}

/**
 * The purposes of the files, each joined by its owner module's PR (D-495). None yet: the first owner
 * module (catalog, logistics, commerce, support or finance) brings the first.
 */
export const MEDIA_PURPOSES: readonly MediaPurpose[] = Object.freeze([]);

/**
 * The named transformations of the public images (SR-096): an image is shown only through one of
 * these, never a size or an effect in the URL. `fit-<n>` fits the image in an n by n box, never
 * larger than it came, for the widths of a `srcset` (docs/DESIGN.md DS-7.4): products 160 to 1280,
 * full-width banners 640 to 1920, the product page's zoom 1600.
 */
export const MEDIA_TRANSFORMATIONS: readonly string[] = Object.freeze([
  'fit-160',
  'fit-320',
  'fit-480',
  'fit-640',
  'fit-960',
  'fit-1280',
  'fit-1600',
  'fit-1920',
]);

const MB = 1024 * 1024;

interface MediaSettingWords {
  key: `media.${string}`;
  title: string;
  group: string;
  defaultValue: number;
  description: string;
}

const files = (words: MediaSettingWords) =>
  defineSetting({
    ...words,
    unit: 'count',
    schema: int(`${words.key} is a whole number.`)
      .min(1, `${words.key} is 1 or more.`)
      .max(10_000, `${words.key} is 10000 or less.`),
    change: settingsChange,
  });

const bytes = (words: MediaSettingWords) =>
  defineSetting({
    ...words,
    unit: 'bytes',
    schema: int(`${words.key} is a whole number of bytes.`)
      .min(MB, `${words.key} is 1 MB or more.`)
      .max(1024 * MB, `${words.key} is 1 GB or less.`),
    change: settingsChange,
  });

const DAY_LIMITS = 'Upload day limits';

/**
 * The upload's day limits of one account, by the IST day (SR-008, D-495 rule 4): a day is full at
 * the files or at the bytes, whichever comes first; and the most unknown files one weekly match
 * deletes (D-497 rule 2). Examples, in the settings; Master changes them (D-522).
 */
export const mediaSettings = {
  commonFiles: files({
    key: 'media.dayLimit.common.files',
    title: 'Files a day, one account',
    group: DAY_LIMITS,
    defaultValue: 30,
    description: 'The files one account may upload in an IST day.',
  }),
  commonBytes: bytes({
    key: 'media.dayLimit.common.bytes',
    title: 'Size a day, one account',
    group: DAY_LIMITS,
    defaultValue: 100 * MB,
    description: 'The bytes one account may upload in an IST day.',
  }),
  sellerCatalogFiles: files({
    key: 'media.dayLimit.sellerCatalog.files',
    title: 'Product images a day, one seller',
    group: DAY_LIMITS,
    defaultValue: 300,
    description: 'The product images one seller account may upload in an IST day.',
  }),
  sellerCatalogBytes: bytes({
    key: 'media.dayLimit.sellerCatalog.bytes',
    title: 'Product images size a day, one seller',
    group: DAY_LIMITS,
    defaultValue: 500 * MB,
    description: 'The bytes of product images one seller account may upload in an IST day.',
  }),
  unknownMax: files({
    key: 'media.match.unknownMax',
    title: 'Unknown files one match deletes',
    group: 'Weekly match',
    defaultValue: 50,
    description:
      'The unknown files one weekly match may delete; with more, it deletes none and alerts.',
  }),
} as const;

// The one part of the media service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { MEDIA_FILE_TYPES } from '@beautinique/shared-contracts';
import { array, enum as enumOf, int, iso, literal, record, strictObject, string, union } from 'zod';

import { ASSET_STATES, REJECT_REASONS } from './records.ts';

/** An asset id: 22 characters of base64url (the only thing business data holds, SR-062). */
export const ASSET_ID = /^[A-Za-z0-9_-]{22}$/;
/** The most assets one `publicUrls` call takes: a page of a list. */
export const PUBLIC_URLS_MAX = 100;
/** The most assets one `setDeleteAt` call names; a whole record's files need none named. */
export const DELETE_AT_MAX = 100;

const assetId = string('assetId is required.').regex(ASSET_ID, 'assetId is an asset id.');
const purpose = string('purpose is required.').regex(
  /^[a-z]+\.[a-z][a-z0-9_]{1,40}$/,
  'purpose is <service>.<thing>.',
);
const id = (name: string) =>
  string(`${name} is required.`)
    .min(1, `${name} must not be empty.`)
    .max(64, `${name} must be at most 64 characters.`);
const at = iso.datetime('A date and time in UTC.');

const assetView = strictObject({
  assetId,
  purpose,
  state: enumOf(ASSET_STATES),
  type: enumOf(MEDIA_FILE_TYPES),
  bytes: int().min(0),
  rejectReason: enumOf(REJECT_REASONS).nullable(),
});

const upload = union([
  strictObject({
    method: literal('POST'),
    url: string(),
    fields: record(string(), string()),
  }),
  strictObject({
    method: literal('PUT'),
    url: string(),
    headers: record(string(), string()),
  }),
]);

const signInput = strictObject(
  {
    purpose,
    accountId: id('accountId'),
    type: enumOf(MEDIA_FILE_TYPES, 'type is jpeg, png, webp, pdf, mp4 or mov.'),
    bytes: int('bytes is a whole number.').min(1, 'bytes is 1 or more.'),
  },
  'A signed upload is { purpose, accountId, type, bytes } and nothing else.',
);

const ofAsset = strictObject(
  { assetId, purpose },
  'A file is { assetId, purpose } and nothing else.',
);

/**
 * The calls the owner services make on media (TASK 06 §6, D-495). Each owner service authorizes its
 * actor first, then names the purpose; media answers only for files of that purpose, and joins a
 * file only to its uploader's record (AC-MEDIA-3). The file never passes through a backend (SR-007).
 */
export const mediaFacade = defineFacade('media', {
  /** A signed upload for one file: its id, and where and how the client sends it (10 minutes). */
  signUpload: {
    input: signInput,
    output: strictObject({ assetId, upload, expiresAt: at }),
  },
  /** After the client's upload: the file checked as the provider has it, `ready` or `rejected`. */
  confirmUpload: { input: ofAsset, output: assetView },
  status: { input: ofAsset, output: assetView },
  /** Joins a `ready` file to the owner's record; the same join again is the same answer. */
  attach: {
    input: strictObject(
      { assetId, purpose, accountId: id('accountId'), recordId: id('recordId') },
      'An attach is { assetId, purpose, accountId, recordId } and nothing else.',
    ),
    output: assetView,
  },
  /** A private file of the record, for 5 minutes (SR-062); a PDF is an attachment. */
  privateUrl: {
    input: strictObject(
      { assetId, purpose, recordId: id('recordId') },
      'A private URL is { assetId, purpose, recordId } and nothing else.',
    ),
    output: strictObject({ url: string(), expiresAt: at }),
  },
  /** The public images' URLs through one named transformation; a file that is not ready has none. */
  publicUrls: {
    input: strictObject(
      {
        assetIds: array(assetId, 'assetIds is a list.')
          .min(1, 'assetIds has one or more.')
          .max(PUBLIC_URLS_MAX, `assetIds has at most ${String(PUBLIC_URLS_MAX)}.`),
        purpose,
        transformation: string('transformation is required.').regex(
          /^[a-z][a-z0-9_]{0,31}$/,
          'transformation is the name of a named transformation.',
        ),
      },
      'Public URLs are { assetIds, purpose, transformation } and nothing else.',
    ),
    output: strictObject({ urls: record(string(), string()) }),
  },
  /**
   * The owner's delete date for its record's attached files, all or some (D-497 rule 1): a date to
   * come, today's or a past one (deleted by the next daily job), or `null` to keep them until it
   * says. The last date given stands; `files` counts the attached files it found.
   */
  setDeleteAt: {
    input: strictObject(
      {
        purpose,
        recordId: id('recordId'),
        assetIds: array(assetId, 'assetIds is a list.')
          .min(1, 'assetIds has one or more.')
          .max(DELETE_AT_MAX, `assetIds has at most ${String(DELETE_AT_MAX)}.`)
          .optional(),
        deleteAt: at.nullable(),
      },
      'A delete date is { purpose, recordId, assetIds, deleteAt } and nothing else.',
    ),
    output: strictObject({ files: int().min(0) }),
  },
});

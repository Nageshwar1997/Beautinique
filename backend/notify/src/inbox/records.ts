import { defineCollection } from '@beautinique/backend-mongo';
import {
  ALERT_BOXES,
  APPS,
  type AlertBox,
  type App,
  type AreaLevel,
} from '@beautinique/shared-contracts';
import type { ObjectId } from 'mongodb';

import type { AlertKindName, Severity } from '../alerts/kinds.ts';

export const INBOX = 'inbox';
export const INBOX_READS = 'inbox_reads';

/** Whose an item is: one account's own inbox, or one of the owner's shared boxes (D-483). */
export type InboxBox = 'account' | AlertBox;

/** Where an alert's push is: none (severity 3), held for the night (D-324), owed, done. */
export type PushState = 'none' | 'night' | 'pending' | 'sent' | 'failed';

/** What an item of a box has of its alert (D-482 rule 5, D-483). */
export interface AlertState {
  kind: AlertKindName;
  severity: Severity;
  service: string;
  /** `<kind>|<service>|<key>`: one fingerprint is one item within the hour. */
  fingerprint: string;
  /** How often it came: once, and again within the hour. */
  count: number;
  lastAt: Date;
  /** When the service said it is right again. */
  resolvedAt?: Date;
  push: PushState;
  /** When its push was last owed: at the start, and again while it goes on (an hour later, by day). */
  pushedAt?: Date;
  /** The "put right" push, owed once a pushed alert is resolved. */
  resolvedPush?: 'pending' | 'sent' | 'failed';
  /** True while a push is owed: the ticker puts its job back on the queue. */
  pushDue: boolean;
  /** The subscriptions the owed push has reached, so a retry does not push them twice. */
  pushedTo: ObjectId[];
  /** Tries the push services turned back (429, 5xx) for the owed push. */
  pushTries: number;
}

/** What a person's own news still owes beyond their inbox (D-541 rule 3): its push, or its email. */
export interface NoticeState {
  /** True until it went: the ticker puts its job on the queue, by day. */
  due: boolean;
  /** The browsers it has reached, so a retry does not push them twice. */
  pushedTo: ObjectId[];
  /** Tries the push services turned back (429, 5xx). */
  tries: number;
  sentBy?: 'push' | 'email';
  sentAt?: Date;
}

/** What a staff member's item about a place has of it (D-549 rule 2): its page, and its email. */
export interface PlaceState {
  /** The hub or the warehouse the news is of: its next event finds the item by it. */
  siteId: string;
  /** The place whose page has it. */
  level: AreaLevel;
  code: number;
  stateCode: number;
  districtCode: number;
  /** When what the item says was put right. */
  resolvedAt?: Date;
  /** True until its email went, or is needed no more: the ticker puts the person's job on the queue. */
  emailDue: boolean;
  /** The email that has it: one for all the places of a person. */
  emailId?: ObjectId;
}

/**
 * One item of an inbox (TASK 07 §3.2, D-482 rule 8): a template's id and its small values (an order
 * number, a status, ids, a place; never a person's name, an amount or an address). Its words are made
 * as it is read.
 */
export interface InboxItem {
  _id: ObjectId;
  box: InboxBox;
  /** An account's own item: whose, and in which app. */
  accountId?: string;
  app?: App;
  /** Like `alert@1`. */
  template: string;
  params: Readonly<Record<string, string | number>>;
  /** An account's own item: read or not. In a box, each reader's reads are in `inbox_reads`. */
  read?: boolean;
  alert?: AlertState;
  /** An account's own item that also goes by push or by email. */
  notice?: NoticeState;
  /** A staff member's own item about a place. */
  place?: PlaceState;
  createdAt: Date;
  /** It goes by TTL after this: the account's or the box's days (settings). */
  expireAt: Date;
}

/**
 * A reader's reads of a box (D-483): one item read (`item`), or every item up to one (`upTo`, a
 * single record for each reader of a box). The unread count is the box's items after `upTo` less
 * the reader's reads after it.
 */
export interface InboxRead {
  _id: ObjectId;
  box: AlertBox;
  accountId: string;
  item?: ObjectId;
  upTo?: ObjectId;
  /** An item's read goes with its item. */
  expireAt?: Date;
}

const ACCOUNT_EXISTS = { accountId: { $exists: true } };

export const inboxCollection = defineCollection({
  name: INBOX,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['box', 'template', 'params', 'createdAt', 'expireAt'],
    properties: {
      box: { enum: ['account', ...ALERT_BOXES] },
      app: { enum: [...APPS] },
      template: { bsonType: 'string' },
      params: { bsonType: 'object' },
      read: { bsonType: 'bool' },
      createdAt: { bsonType: 'date' },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [
    // An account's pages, the newest first, and its unread count.
    {
      name: 'accountId_id',
      key: { accountId: 1, _id: -1 },
      partialFilterExpression: ACCOUNT_EXISTS,
    },
    {
      name: 'accountId_read',
      key: { accountId: 1, read: 1 },
      partialFilterExpression: ACCOUNT_EXISTS,
    },
    // A box's pages and its count.
    { name: 'box_id', key: { box: 1, _id: -1 } },
    // An alert that came again within the hour, or is put right. An index with a filter serves only a
    // query that says as much itself, on the very same path: `alert.fingerprint`, not `alert`.
    {
      name: 'alertFingerprintSet_id',
      key: { 'alert.fingerprint': 1, _id: -1 },
      partialFilterExpression: { 'alert.fingerprint': { $exists: true } },
    },
    // The same with a filter that no query meets: it goes with the next release (§10.4 rules 2 and 3).
    {
      name: 'alertFingerprint_id',
      key: { 'alert.fingerprint': 1, _id: -1 },
      partialFilterExpression: { alert: { $exists: true } },
    },
    // The pushes still owed: the ticker's list.
    {
      name: 'alertPushDue_id',
      key: { 'alert.pushDue': 1, _id: 1 },
      partialFilterExpression: { 'alert.pushDue': true },
    },
    // The same for a person's own news.
    {
      name: 'noticeDue_id',
      key: { 'notice.due': 1, _id: 1 },
      partialFilterExpression: { 'notice.due': true },
    },
    // A site's items, to put them right or to take their place.
    {
      name: 'placeSiteId',
      key: { 'place.siteId': 1 },
      partialFilterExpression: { 'place.siteId': { $exists: true } },
    },
    // Whose email is still owed, and for which places.
    {
      name: 'placeEmailDue_accountId_id',
      key: { 'place.emailDue': 1, accountId: 1, _id: 1 },
      partialFilterExpression: { 'place.emailDue': true },
    },
    { name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: {
    // An account's delete takes its inbox (TASK 07 §4 rule 4); the boxes are no one's.
    run: async ({ db, session, accountId }) => {
      await db.collection(INBOX).deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

export const inboxReadsCollection = defineCollection({
  name: INBOX_READS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['box', 'accountId'],
    properties: {
      box: { enum: [...ALERT_BOXES] },
      accountId: { bsonType: 'string' },
      item: { bsonType: 'objectId' },
      upTo: { bsonType: 'objectId' },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [
    // One read of an item for each reader, and one `upTo` (no item) for each reader of a box.
    { name: 'box_accountId_item', key: { box: 1, accountId: 1, item: 1 }, unique: true },
    { name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(INBOX_READS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

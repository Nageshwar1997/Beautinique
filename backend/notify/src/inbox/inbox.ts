import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import {
  defineSetting,
  notifyPermissions,
  type AlertBox,
  type App,
  type AreaLevel,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type Filter, type MongoServerError } from 'mongodb';
import { int } from 'zod';

import { NOTE_KINDS } from '../alerts/kinds.ts';
import type { NotifyLogger } from '../logger.ts';
import {
  INBOX,
  INBOX_READS,
  type InboxItem,
  type InboxRead,
  type NoticeState,
  type PlaceState,
} from './records.ts';
import type { InboxTemplate } from './templates.ts';

const days = (key: string) =>
  int(`${key} is a whole number.`)
    .min(1, `${key} is 1 or more.`)
    .max(3650, `${key} is 3650 or less.`);

/** How long inbox items stay (D-482 rule 8): settings of notify, which Master changes (D-522). */
export const inboxSettings = {
  accountDays: defineSetting({
    key: 'notify.inbox.accountDays',
    title: 'Days in a person’s inbox',
    group: 'Inbox',
    unit: 'days',
    change: notifyPermissions.settingsChange,
    schema: days('notify.inbox.accountDays'),
    defaultValue: 90,
    description: "The days an item stays in a person's own inbox.",
  }),
  boxDays: defineSetting({
    key: 'notify.inbox.boxDays',
    title: 'Days in the ops and security boxes',
    group: 'Inbox',
    unit: 'days',
    change: notifyPermissions.settingsChange,
    schema: days('notify.inbox.boxDays'),
    defaultValue: 365,
    description: "The days an alert stays in the owner's ops and security boxes.",
  }),
} as const;

export interface InboxDays {
  readonly accountDays: number;
  readonly boxDays: number;
}

export const DEFAULT_INBOX_DAYS: InboxDays = Object.freeze({
  accountDays: inboxSettings.accountDays.defaultValue,
  boxDays: inboxSettings.boxDays.defaultValue,
});

/** Whose inbox a request reads: the account's own, or a box as this account reads it (D-483). */
export type InboxOwner =
  | { readonly kind: 'account'; readonly accountId: string }
  | { readonly kind: 'box'; readonly box: AlertBox; readonly accountId: string };

/** One item as the app shows it (the route's `inboxItemSchema`). */
export interface ShownItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  alert: { severity: 1 | 2 | 3; count: number; lastAt: string; resolvedAt: string | null } | null;
  place: { level: AreaLevel; code: number; resolvedAt: string | null } | null;
}

export interface InboxPage {
  items: ShownItem[];
  next: string | null;
}

/** What an account's own item is asked with. */
export interface AccountItem {
  accountId: string;
  app: App;
  template: string;
  params: Readonly<Record<string, string | number>>;
}

const DAY_MS = 24 * 60 * 60_000;
const NO_ID = new ObjectId('000000000000000000000000');
const DUPLICATE_KEY = 11000;
const isDuplicate = (error: unknown) => (error as Partial<MongoServerError>).code === DUPLICATE_KEY;

export interface InboxOptions {
  db: Db;
  clock: Clock;
  templates: ReadonlyMap<string, InboxTemplate>;
  days: () => InboxDays;
  logger: NotifyLogger;
}

/**
 * The in-app inbox (TASK 07 §3.2): a person's own items, and the owner's shared boxes with each
 * reader's reads (D-483). Pages by cursor, the newest first; the words are made as it is read.
 */
export function createInbox({ db, clock, templates, days, logger }: InboxOptions) {
  const items = db.collection<InboxItem>(INBOX);
  const reads = db.collection<InboxRead>(INBOX_READS);
  const opts = { maxTimeMS: QUERY_MAX_TIME_MS };

  const filterOf = (owner: InboxOwner): Filter<InboxItem> =>
    owner.kind === 'account' ? { accountId: owner.accountId } : { box: owner.box };

  function show(item: InboxItem, read: boolean): ShownItem {
    const template = templates.get(item.template);
    let text = { title: 'A notice', body: 'This notice can no longer be shown.' };
    if (template === undefined) {
      logger.error(
        { itemId: item._id.toHexString(), template: item.template },
        'An inbox item has no template.',
      );
    } else {
      text = template.render({ params: item.params, ...(item.alert ? { alert: item.alert } : {}) });
    }
    const { alert, place } = item;
    return {
      id: item._id.toHexString(),
      ...text,
      createdAt: item.createdAt.toISOString(),
      read,
      alert:
        alert === undefined
          ? null
          : {
              severity: alert.severity,
              count: alert.count,
              lastAt: alert.lastAt.toISOString(),
              resolvedAt: alert.resolvedAt?.toISOString() ?? null,
            },
      place:
        place === undefined
          ? null
          : {
              level: place.level,
              code: place.code,
              resolvedAt: place.resolvedAt?.toISOString() ?? null,
            },
    };
  }

  /** A reader's `upTo` of a box: every item up to it is read. */
  // Ids of one length in small hex sort as their bytes do: the time first.
  const atOrBefore = (id: ObjectId, upTo: ObjectId): boolean =>
    id.toHexString() <= upTo.toHexString();

  async function upToOf(box: AlertBox, accountId: string): Promise<ObjectId> {
    const mark = await reads.findOne({ box, accountId, item: { $exists: false } }, opts);
    return mark?.upTo ?? NO_ID;
  }

  return {
    /**
     * Puts an item in an account's own inbox: in the transaction of the event it came with, when
     * given one, with what it still owes by push or email (`notice`), and with the place it is
     * about (`place`).
     */
    async addForAccount(
      item: AccountItem,
      {
        session,
        notice,
        place,
      }: { session?: ClientSession; notice?: NoticeState; place?: PlaceState } = {},
    ): Promise<string> {
      const template = templates.get(item.template);
      if (template?.params === undefined) {
        throw new RangeError(`No account inbox item uses the template ${item.template}.`);
      }
      const now = clock.now();
      const record: InboxItem = {
        _id: new ObjectId(),
        box: 'account',
        accountId: item.accountId,
        app: item.app,
        template: item.template,
        params: template.params.parse(item.params),
        read: false,
        ...(notice === undefined ? {} : { notice }),
        ...(place === undefined ? {} : { place }),
        createdAt: now,
        expireAt: new Date(now.getTime() + days().accountDays * DAY_MS),
      };
      await items.insertOne(record, session === undefined ? opts : { session });
      return record._id.toHexString();
    },

    /**
     * A page, the newest first: the items before `cursor`, and the cursor of the next page. `open`
     * keeps a box's alerts that are not put right yet (D-508), notes left out (D-510).
     */
    async page(
      owner: InboxOwner,
      { cursor, limit, open = false }: { cursor?: string; limit: number; open?: boolean },
    ): Promise<InboxPage> {
      const filter: Filter<InboxItem> = filterOf(owner);
      if (cursor !== undefined) filter._id = { $lt: new ObjectId(cursor) };
      if (open) {
        filter['alert.resolvedAt'] = { $exists: false };
        // A note has nothing to put right, so it is never open (D-510).
        filter['alert.kind'] = { $nin: [...NOTE_KINDS] };
      }
      const found = await items
        .find(filter, { ...opts, sort: { _id: -1 }, limit: limit + 1 })
        .toArray();
      const shown = found.slice(0, limit);
      let isRead = (item: InboxItem) => item.read === true;
      if (owner.kind === 'box' && shown.length > 0) {
        const upTo = await upToOf(owner.box, owner.accountId);
        const ids = shown.map((item) => item._id);
        const one = await reads
          .find(
            { box: owner.box, accountId: owner.accountId, item: { $in: ids } },
            { ...opts, projection: { item: 1 } },
          )
          .toArray();
        const readIds = new Set(one.map((read) => read.item?.toHexString()));
        isRead = (item) => atOrBefore(item._id, upTo) || readIds.has(item._id.toHexString());
      }
      const last = shown.at(-1);
      return {
        items: shown.map((item) => show(item, isRead(item))),
        next: found.length > limit && last !== undefined ? last._id.toHexString() : null,
      };
    },

    async unreadCount(owner: InboxOwner): Promise<number> {
      if (owner.kind === 'account') {
        return items.countDocuments({ accountId: owner.accountId, read: false }, opts);
      }
      const upTo = await upToOf(owner.box, owner.accountId);
      const [after, readAfter] = await Promise.all([
        items.countDocuments({ box: owner.box, _id: { $gt: upTo } }, opts),
        reads.countDocuments(
          { box: owner.box, accountId: owner.accountId, item: { $gt: upTo } },
          opts,
        ),
      ]);
      return Math.max(0, after - readAfter);
    },

    /** Marks one item read; `false` when the owner has no such item. */
    async markRead(owner: InboxOwner, id: string): Promise<boolean> {
      const _id = new ObjectId(id);
      if (owner.kind === 'account') {
        const marked = await items.updateOne(
          { _id, accountId: owner.accountId },
          { $set: { read: true } },
          opts,
        );
        return marked.matchedCount === 1;
      }
      const item = await items.findOne(
        { _id, box: owner.box },
        { ...opts, projection: { expireAt: 1 } },
      );
      if (item === null) return false;
      if (atOrBefore(_id, await upToOf(owner.box, owner.accountId))) return true;
      try {
        await reads.updateOne(
          { box: owner.box, accountId: owner.accountId, item: _id },
          { $setOnInsert: { expireAt: item.expireAt } },
          { ...opts, upsert: true },
        );
      } catch (error) {
        // The same item read twice at once: the other one wrote it.
        if (!isDuplicate(error)) throw error;
      }
      return true;
    },

    /** Marks every item read: an account's own at once; a box's by moving the reader's `upTo`. */
    async markAllRead(owner: InboxOwner): Promise<void> {
      if (owner.kind === 'account') {
        await items.updateMany(
          { accountId: owner.accountId, read: false },
          { $set: { read: true } },
          opts,
        );
        return;
      }
      const newest = await items.findOne(
        { box: owner.box },
        { ...opts, sort: { _id: -1 }, projection: { _id: 1 } },
      );
      if (newest === null) return;
      const where = { box: owner.box, accountId: owner.accountId };
      try {
        await reads.updateOne(
          { ...where, item: { $exists: false } },
          { $max: { upTo: newest._id } },
          { ...opts, upsert: true },
        );
      } catch (error) {
        if (!isDuplicate(error)) throw error;
        await reads.updateOne(
          { ...where, item: { $exists: false } },
          { $max: { upTo: newest._id } },
          opts,
        );
      }
      await reads.deleteMany({ ...where, item: { $lte: newest._id } }, opts);
    },
  };
}

export type Inbox = ReturnType<typeof createInbox>;

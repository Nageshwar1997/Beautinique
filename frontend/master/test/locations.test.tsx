import {
  locationDigest,
  logisticsPermissions,
  splitLocationFile,
  type LocationFile,
} from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  apiError,
  fails,
  NOW,
  openMaster,
  OWNER_PERMISSIONS,
  sessionOf,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const SELF = sessionOf().accountId;
const HOUR = 3_600_000;
// A code given a moment ago: the step-up holds for the whole test.
const FRESH = new Date(Date.now() + HOUR).toISOString();
const IMPORT_ID = 'c'.repeat(24);
const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is not answering.');

// A made-up file of npm run location:prepare: one state, one district, two sub-districts.
const FILE: LocationFile = {
  format: 1,
  source: 'lgd',
  downloadedOn: '2026-11-22',
  states: [{ code: 27, name: 'Maharashtra' }],
  districts: [{ code: 490, name: 'Pune', stateCode: 27 }],
  subDistricts: [
    { code: 4185, name: 'Haveli', districtCode: 490 },
    { code: 4186, name: 'Mulshi', districtCode: 490 },
  ],
  pincodes: [
    {
      pincode: '411001',
      states: [27],
      subDistricts: [{ code: 4185, villages: 12 }],
      primary: 4185,
    },
    {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 3 },
        { code: 4186, villages: 9 },
      ],
      primary: 4186,
    },
  ],
};
const PARTS = splitLocationFile(FILE);
const DIGEST = await locationDigest(PARTS);
const COUNTS = { states: 1, districts: 1, subDistricts: 2, pincodes: 2 };

const SUMMARY = {
  lastImport: {
    id: 'd'.repeat(24),
    downloadedOn: '2026-08-01',
    appliedAt: '2026-08-02T05:30:00.000Z',
    appliedBy: SELF,
  },
  counts: {
    states: 36,
    districts: 790,
    subDistricts: 7112,
    pincodes: 17869,
    unmapped: 151,
    review: 9713,
  },
};
const EMPTY = {
  lastImport: null,
  counts: { states: 0, districts: 0, subDistricts: 0, pincodes: 0, unmapped: 0, review: 0 },
};

const DRY_RUN = {
  states: { added: 1, changed: 0, same: 0, missing: 0 },
  districts: { added: 1, changed: 0, same: 0, missing: 0 },
  subDistricts: { added: 2, changed: 0, same: 0, missing: 0 },
  pincodes: { added: 2, changed: 0, same: 0, missing: 0 },
  invalid: 0,
  errors: [],
  primaryDiffers: 0,
  unmapped: 0,
  review: 1,
  twoStates: 0,
};

function importOf(overrides: Record<string, unknown> = {}) {
  return {
    id: IMPORT_ID,
    status: 'uploading',
    downloadedOn: FILE.downloadedOn,
    digest: DIGEST,
    parts: PARTS.length,
    received: 0,
    counts: COUNTS,
    createdAt: NOW,
    createdBy: SELF,
    checkedAt: null,
    dryRun: null,
    progress: null,
    appliedAt: null,
    appliedBy: null,
    ...overrides,
  };
}

const fileOf = (text: string, name = 'location-master-2026-11-22.json') =>
  new File([text], name, { type: 'application/json' });

function fileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('The page has no file input.');
  return input;
}

describe('the Locations page (D-528 rule 5)', () => {
  it('shows the location master, its last import and the recent imports', async () => {
    openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () =>
          Promise.resolve({
            items: [
              importOf({ id: 'd'.repeat(24), status: 'applied', appliedAt: NOW, appliedBy: SELF }),
            ],
          }),
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Locations' })).toBeInTheDocument();
    const master = await screen.findByRole('region', { name: 'Location master' });
    expect(master).toHaveTextContent('LGD download of 1 Aug 2026, applied');
    expect(master).toHaveTextContent('by You');
    expect(master).toHaveTextContent('17,869');
    expect(master).toHaveTextContent('7,112');
    expect(master).toHaveTextContent('9,713');
    const recent = screen.getByRole('region', { name: 'Recent imports' });
    expect(within(recent).getAllByRole('listitem')).toHaveLength(1);
    expect(recent).toHaveTextContent('Applied');
    expect(screen.getByRole('button', { name: 'Choose the file' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    // The nav has the page, beside Settings.
    const nav = screen.getAllByRole('link', { name: 'Locations' });
    expect(nav.length).toBeGreaterThan(0);
  });

  it('sends a file in parts, shows its dry run, and applies it with a fresh code', async () => {
    let server = importOf();
    let reads = 0;
    const app = openMaster({
      path: '/locations',
      stepUpUntil: FRESH,
      replies: {
        location: () => Promise.resolve(EMPTY),
        locationImports: () => Promise.resolve({ items: [] }),
        locationImportCreate: () => Promise.resolve(importOf()),
        locationImportPart: () => Promise.resolve(undefined),
        locationImportCheck: () => {
          server = importOf({
            status: 'ready',
            checkedAt: NOW,
            dryRun: DRY_RUN,
            received: PARTS.length,
          });
          return Promise.resolve(server);
        },
        locationImport: () => {
          reads += 1;
          const answer = server;
          // An apply that is read once moving ends at the next read.
          if (server.status === 'applying') {
            server = importOf({
              status: 'applied',
              appliedAt: NOW,
              appliedBy: SELF,
              dryRun: DRY_RUN,
            });
          }
          return Promise.resolve(answer);
        },
        locationImportApply: () => {
          server = importOf({
            status: 'applying',
            dryRun: DRY_RUN,
            progress: { done: 2, total: 6 },
          });
          return Promise.resolve(server);
        },
      },
    });
    await screen.findByRole('button', { name: 'Choose the file' });
    await app.user.upload(fileInput(), fileOf(JSON.stringify(FILE)));

    const result = await screen.findByRole('table', { name: 'What the import changes' });
    expect(within(result).getByRole('row', { name: /Sub-districts/ })).toHaveTextContent('2');
    expect(screen.getByText(/1 pincodes have more than one sub-district/)).toBeInTheDocument();
    expect(screen.getByText('Ready to apply')).toBeInTheDocument();
    expect(app.fake.inputs('locationImportCreate')).toEqual([
      {
        body: {
          format: 1,
          downloadedOn: '2026-11-22',
          digest: DIGEST,
          parts: PARTS.length,
          counts: COUNTS,
        },
      },
    ]);
    expect(app.fake.inputs('locationImportPart')).toEqual(
      PARTS.map((part, index) => ({
        params: { importId: IMPORT_ID, part: String(index + 1) },
        body: { part },
      })),
    );
    expect(app.fake.inputs('locationImportCheck')).toEqual([{ params: { importId: IMPORT_ID } }]);

    await app.user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Applying: 2 of 6 records')).toBeInTheDocument();
    expect(app.fake.inputs('locationImportApply')).toEqual([
      { params: { importId: IMPORT_ID }, body: { digest: DIGEST } },
    ]);
    // The page asks again while it applies, and says when it is done.
    expect(
      await screen.findAllByText('Location master updated', {}, { timeout: 5_000 }),
    ).not.toHaveLength(0);
    expect(reads).toBeGreaterThan(2);
    await waitFor(() => {
      expect(app.fake.inputs('location').length).toBeGreaterThan(1);
    });
  });

  it('an apply whose job ends before the next read still says so and reads the master again', async () => {
    const ready = importOf({ status: 'ready', checkedAt: NOW, dryRun: DRY_RUN });
    let server = ready;
    const app = openMaster({
      path: '/locations',
      stepUpUntil: FRESH,
      replies: {
        location: () => Promise.resolve(EMPTY),
        locationImports: () => Promise.resolve({ items: [ready] }),
        locationImport: () => Promise.resolve(server),
        locationImportApply: () => {
          // The job is done by the time the page asks.
          server = importOf({
            status: 'applied',
            appliedAt: NOW,
            appliedBy: SELF,
            dryRun: DRY_RUN,
          });
          return Promise.resolve(
            importOf({ status: 'applying', dryRun: DRY_RUN, progress: { done: 0, total: 6 } }),
          );
        },
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Apply' }));
    expect(await screen.findAllByText('Location master updated')).not.toHaveLength(0);
    await waitFor(() => {
      expect(app.fake.inputs('location').length).toBeGreaterThan(1);
    });
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  describe('an answer that was lost: the import is read again before the page speaks', () => {
    const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
    const ready = importOf({ status: 'ready', checkedAt: NOW, dryRun: DRY_RUN });

    /** The page with an import ready to apply; `set` is the import as the server has it then. */
    async function openReady(
      apply: (set: (next: ReturnType<typeof importOf> | 'unread') => void) => unknown,
    ) {
      let server: ReturnType<typeof importOf> | 'unread' = ready;
      const app = openMaster({
        path: '/locations',
        stepUpUntil: FRESH,
        replies: {
          location: () => Promise.resolve(EMPTY),
          locationImports: () => Promise.resolve({ items: [ready] }),
          locationImport: () =>
            server === 'unread' ? Promise.reject(lost) : Promise.resolve(server),
          locationImportApply: () =>
            apply((next) => {
              server = next;
            }),
        },
      });
      await app.user.click(await screen.findByRole('button', { name: 'Apply' }));
    }

    it('an apply the server took shows its progress, never "Not applied"', async () => {
      await openReady((set) => {
        set(importOf({ status: 'applying', dryRun: DRY_RUN, progress: { done: 2, total: 6 } }));
        throw lost;
      });
      expect(
        await screen.findByRole('progressbar', { name: 'Applying: 2 of 6 records' }),
      ).toBeInTheDocument();
      expect(screen.queryByText('Not applied')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    });

    it('an apply the server did not take is "Not applied", and can be pressed again', async () => {
      await openReady(() => {
        throw lost;
      });
      expect(await screen.findByText('Not applied')).toBeInTheDocument();
      expect(screen.getByText(lost.message)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
    });

    it('an apply whose import cannot be read either is not known', async () => {
      await openReady((set) => {
        set('unread');
        throw lost;
      });
      expect(await screen.findByText('Not known whether it was applied')).toBeInTheDocument();
      expect(screen.queryByText('Not applied')).toBeNull();
    });

    it('a check the server took shows the dry run, not "The file did not go"', async () => {
      let server = importOf();
      const app = openMaster({
        path: '/locations',
        replies: {
          location: () => Promise.resolve(EMPTY),
          locationImports: () => Promise.resolve({ items: [] }),
          locationImportCreate: () => Promise.resolve(importOf()),
          locationImportPart: () => Promise.resolve(undefined),
          locationImportCheck: () => {
            server = importOf({
              status: 'ready',
              checkedAt: NOW,
              dryRun: DRY_RUN,
              received: PARTS.length,
            });
            throw apiError(502, 'INTERNAL', 'Something went wrong. Try again.');
          },
          locationImport: () => Promise.resolve(server),
        },
      });
      await screen.findByRole('button', { name: 'Choose the file' });
      await app.user.upload(fileInput(), fileOf(JSON.stringify(FILE)));
      expect(
        await screen.findByRole('table', { name: 'What the import changes' }),
      ).toBeInTheDocument();
      expect(screen.queryByText('The file did not go')).toBeNull();
      expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
    });

    it('a check the server did not take can be tried again', async () => {
      const app = openMaster({
        path: '/locations',
        replies: {
          location: () => Promise.resolve(EMPTY),
          locationImports: () => Promise.resolve({ items: [] }),
          locationImportCreate: () => Promise.resolve(importOf()),
          locationImportPart: () => Promise.resolve(undefined),
          locationImportCheck: fails(lost),
          locationImport: () => Promise.resolve(importOf({ received: PARTS.length })),
        },
      });
      await screen.findByRole('button', { name: 'Choose the file' });
      await app.user.upload(fileInput(), fileOf(JSON.stringify(FILE)));
      expect(await screen.findByText('The file did not go')).toBeInTheDocument();
      await app.user.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(app.fake.inputs('locationImportCheck')).toHaveLength(2);
      });
      expect(app.fake.inputs('locationImportPart')).toHaveLength(PARTS.length);
    });
  });

  it('a dry run that ends shows its new status in the recent imports too', async () => {
    let server = importOf();
    const app = openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(EMPTY),
        locationImports: () =>
          Promise.resolve({ items: server.status === 'uploading' ? [] : [server] }),
        locationImportCreate: () => Promise.resolve(importOf()),
        locationImportPart: () => Promise.resolve(undefined),
        // As live: the check answers while its job runs, and a later read finds it done.
        locationImportCheck: () => {
          server = importOf({ status: 'checking', received: PARTS.length });
          return Promise.resolve(server);
        },
        locationImport: () => {
          const answer = server;
          if (server.status === 'checking') {
            server = importOf({
              status: 'ready',
              checkedAt: NOW,
              dryRun: DRY_RUN,
              received: PARTS.length,
            });
          }
          return Promise.resolve(answer);
        },
      },
    });
    await screen.findByRole('button', { name: 'Choose the file' });
    await app.user.upload(fileInput(), fileOf(JSON.stringify(FILE)));

    expect(
      await screen.findByRole('table', { name: 'What the import changes' }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    const recent = screen.getByRole('region', { name: 'Recent imports' });
    await waitFor(() => {
      expect(recent).toHaveTextContent('Ready to apply');
    });
    expect(recent).not.toHaveTextContent('Checking');
  });

  it('refuses a file that is not JSON, or not a file of the prepare, and sends nothing', async () => {
    const app = openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(EMPTY),
        locationImports: () => Promise.resolve({ items: [] }),
      },
    });
    await screen.findByRole('button', { name: 'Choose the file' });
    await app.user.upload(fileInput(), fileOf('not json', 'pincodes.json'));
    expect(await screen.findByText('pincodes.json is not a JSON file.')).toBeInTheDocument();
    await app.user.upload(fileInput(), fileOf(JSON.stringify({ format: 2 }), 'other.json'));
    expect(
      await screen.findByText(/other\.json is not a file of npm run location:prepare/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(app.fake.inputs('locationImportCreate')).toEqual([]);
  });

  it('a wrong file beside an import that waits leaves it there, with its Apply', async () => {
    const ready = importOf({ status: 'ready', checkedAt: NOW, dryRun: DRY_RUN });
    const app = openMaster({
      path: '/locations',
      stepUpUntil: '2099-01-01T00:00:00.000Z',
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () => Promise.resolve({ items: [ready] }),
        locationImport: () => Promise.resolve(ready),
        locationImportApply: () => new Promise(() => undefined),
      },
    });
    const card = within(await screen.findByRole('region', { name: 'Import' }));
    await card.findByRole('button', { name: 'Apply' });
    await app.user.upload(fileInput(), fileOf('not json', 'notes.json'));
    expect(await card.findByText('notes.json is not a JSON file.')).toBeInTheDocument();
    expect(card.getByText(/The dry run found no error/)).toBeInTheDocument();
    expect(card.getByText('Ready to apply')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Choose another file' })).toBeEnabled();
    expect(app.fake.inputs('locationImportCreate')).toEqual([]);
    // The wrong file is over once the import that waits goes on.
    await app.user.click(card.getByRole('button', { name: 'Apply' }));
    expect(card.queryByText('The file did not go')).toBeNull();
    expect(app.fake.inputs('locationImportApply')).toHaveLength(1);
  });

  it('a new import with no answer reads the one that waits again: it may be closed by it', async () => {
    const ready = importOf({ status: 'ready', checkedAt: NOW, dryRun: DRY_RUN });
    const closed = importOf({ status: 'cancelled', checkedAt: NOW, dryRun: DRY_RUN });
    const app = openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () => Promise.resolve({ items: [ready] }),
        locationImport: () => Promise.resolve(ready),
        locationImportCreate: () => {
          app.fake.reply('locationImport', () => Promise.resolve(closed));
          return Promise.reject(apiError(0, 'TIMEOUT', 'The server took too long to answer.'));
        },
      },
    });
    const card = within(await screen.findByRole('region', { name: 'Import' }));
    await card.findByRole('button', { name: 'Apply' });
    await app.user.upload(fileInput(), fileOf(JSON.stringify(FILE)));
    expect(await card.findByText('The server took too long to answer.')).toBeInTheDocument();
    await waitFor(() => {
      expect(card.queryByRole('button', { name: 'Apply' })).toBeNull();
    });
    expect(app.fake.inputs('locationImport')).toHaveLength(2);
  });

  it('a part that fails can be sent again, and the rest go on from it', async () => {
    let failOnce = true;
    const app = openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(EMPTY),
        locationImports: () => Promise.resolve({ items: [] }),
        locationImportCreate: () => Promise.resolve(importOf()),
        locationImport: () => Promise.resolve(importOf()),
        locationImportPart: (input: { params: { part: string } }) => {
          if (input.params.part === '2' && failOnce) {
            failOnce = false;
            return Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.'));
          }
          return Promise.resolve(undefined);
        },
        locationImportCheck: () => Promise.resolve(importOf({ status: 'checking' })),
      },
    });
    await screen.findByRole('button', { name: 'Choose the file' });
    await app.user.upload(fileInput(), fileOf(JSON.stringify(FILE)));
    expect(await screen.findByText('The file did not go')).toBeInTheDocument();
    expect(screen.getByText('The server is busy.')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(app.fake.inputs('locationImportCheck')).toHaveLength(1);
    });
    const sent = (app.fake.inputs('locationImportPart') as { params: { part: string } }[]).map(
      ({ params }) => params.part,
    );
    expect(sent).toEqual(['1', '2', ...PARTS.slice(1).map((_, index) => String(index + 2))]);
  });

  describe('the places in use that the file moves or does not have', () => {
    const inUseOf = (code: number, name: string, now: string | null) => ({
      level: 'subDistrict',
      code,
      name,
      before: 'Pune, Maharashtra',
      now,
    });
    const openWith = (inUse: Record<string, unknown>) => {
      const ready = importOf({ status: 'ready', checkedAt: NOW, dryRun: { ...DRY_RUN, inUse } });
      openMaster({
        path: '/locations',
        replies: {
          location: () => Promise.resolve(SUMMARY),
          locationImports: () => Promise.resolve({ items: [ready] }),
          locationImport: () => Promise.resolve(ready),
        },
      });
    };

    it('are named before the apply, with where each one goes', async () => {
      openWith({
        missing: 1,
        moved: 2,
        places: [
          { level: 'state', code: 29, name: 'Karnataka', before: '', now: null },
          { level: 'district', code: 491, name: 'Satara', before: 'Maharashtra', now: 'Goa' },
          inUseOf(4185, 'Haveli', 'Satara, Goa'),
        ],
      });
      expect(
        await screen.findByText('3 places in use move or are not in the file'),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
        expect.arrayContaining([
          'State Karnataka: not in the file',
          'District Satara (Maharashtra): moves to Goa',
          'Sub-district Haveli (Pune, Maharashtra): moves to Satara, Goa',
        ]),
      );
      expect(screen.queryByText(/The first/)).toBeNull();
      // It is a warning only: the owner may still apply.
      expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
    });

    it.each([
      [1, '1 place in use moves or is not in the file', false],
      [1_060, '1,060 places in use move or are not in the file', true],
    ])('are counted, all %i of them', async (missing, title, more) => {
      openWith({ missing, moved: 0, places: [inUseOf(4185, 'Haveli', null)] });
      expect(await screen.findByText(title)).toBeInTheDocument();
      expect(screen.queryAllByText(/The first 1:$/)).toHaveLength(more ? 1 : 0);
    });
  });

  it('AC-MASTER-4: picks up an open import with errors: its errors, no Apply, and another file to choose', async () => {
    const rejected = importOf({
      status: 'rejected',
      checkedAt: NOW,
      dryRun: {
        ...DRY_RUN,
        invalid: 1,
        errors: [
          {
            kind: 'pincodes',
            key: '411001',
            message: 'Its primary is not one of its sub-districts.',
          },
        ],
      },
    });
    openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () => Promise.resolve({ items: [rejected] }),
        locationImport: () => Promise.resolve(rejected),
      },
    });
    expect(await screen.findByText('1 errors: nothing can be applied')).toBeInTheDocument();
    expect(
      screen.getByText('Pincodes 411001: Its primary is not one of its sub-districts.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Choose another file' })).toBeEnabled();
  });

  it('a stopped apply can be tried again; a staff without the permissions sees no buttons', async () => {
    const failed = importOf({ status: 'failed', checkedAt: NOW, dryRun: DRY_RUN });
    openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () => Promise.resolve({ items: [failed] }),
        locationImport: () => Promise.resolve(failed),
      },
    });
    expect(await screen.findByText('The apply stopped before its end')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('shows only the master to one who may read it', async () => {
    const failed = importOf({ status: 'failed', checkedAt: NOW, dryRun: DRY_RUN });
    openMaster({
      path: '/locations',
      permissions: [
        ...OWNER_PERMISSIONS.filter(
          (name) =>
            name !== logisticsPermissions.locationImport.name &&
            name !== logisticsPermissions.locationApply.name,
        ),
      ],
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () => Promise.resolve({ items: [failed] }),
        locationImport: () => Promise.resolve(failed),
      },
    });
    expect(await screen.findByText('The apply stopped before its end')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Choose/ })).toBeNull();
  });

  // A new import closes the one that is open: no file is asked for till the page knows that one.
  it('an open import that is not read yet, or does not load, never looks like no import', async () => {
    const ready = importOf({ status: 'ready', checkedAt: NOW, dryRun: DRY_RUN });
    const first = Promise.withResolvers<unknown>();
    const app = openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () => Promise.resolve({ items: [ready] }),
        locationImport: () => first.promise,
      },
    });
    const card = within(await screen.findByRole('region', { name: 'Import' }));
    expect(card.getByText('Loading the open import')).toBeInTheDocument();
    expect(card.queryByRole('button')).toBeNull();
    expect(card.queryByText(/Make the file on the laptop/)).toBeNull();

    first.reject(asleep);
    expect(await card.findByText('The open import did not load')).toBeInTheDocument();
    expect(card.getByText('Logistics is not answering.')).toBeInTheDocument();
    expect(card.queryByRole('button', { name: /Choose/ })).toBeNull();
    expect(card.queryByText(/Make the file on the laptop/)).toBeNull();

    app.fake.reply('locationImport', () => Promise.resolve(ready));
    await app.user.click(card.getByRole('button', { name: 'Try again' }));
    expect(await card.findByRole('button', { name: 'Apply' })).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Choose another file' })).toBeInTheDocument();
    expect(card.queryByText('The open import did not load')).toBeNull();
  });

  it('keeps the open import when reading it again fails, and says so', async () => {
    const ready = importOf({ status: 'ready', checkedAt: NOW, dryRun: DRY_RUN });
    const app = openMaster({
      path: '/locations',
      replies: {
        location: () => Promise.resolve(SUMMARY),
        locationImports: () => Promise.resolve({ items: [ready] }),
        locationImport: () => Promise.resolve(ready),
      },
    });
    const table = await screen.findByRole('table', { name: 'What the import changes' });
    app.fake.reply('locationImport', fails(asleep));
    await app.readAgain('locationImport');
    expect(await screen.findByText('The open import did not load again')).toBeInTheDocument();
    expect(table).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();

    app.fake.reply('locationImport', () => Promise.resolve(ready));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText('The open import did not load again')).toBeNull();
    });
  });

  it.each(['location', 'locationImports'] as const)(
    'keeps the page, and a file that waits to go on, when reading %s again fails',
    async (read) => {
      let failOnce = true;
      const app = openMaster({
        path: '/locations',
        replies: {
          location: () => Promise.resolve(SUMMARY),
          locationImports: () => Promise.resolve({ items: [] }),
          locationImportCreate: () => Promise.resolve(importOf()),
          locationImport: () => Promise.resolve(importOf()),
          locationImportPart: () => {
            if (!failOnce) return Promise.resolve(undefined);
            failOnce = false;
            return Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.'));
          },
          locationImportCheck: () => Promise.resolve(importOf({ status: 'checking' })),
        },
      });
      await screen.findByRole('button', { name: 'Choose the file' });
      await app.user.upload(fileInput(), fileOf(JSON.stringify(FILE)));
      expect(await screen.findByText('The file did not go')).toBeInTheDocument();

      app.fake.reply(read, fails(asleep));
      await app.readAgain(read);
      expect(await screen.findByText('The location master did not load again')).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Location master' })).toHaveTextContent('17,869');
      expect(screen.getByRole('region', { name: 'Recent imports' })).toBeInTheDocument();
      // The file goes on from the part that failed: it was not lost with the page.
      const card = within(screen.getByRole('region', { name: 'Import' }));
      await app.user.click(card.getByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(app.fake.inputs('locationImportCheck')).toHaveLength(1);
      });
      expect(app.fake.inputs('locationImportCreate')).toHaveLength(1);

      app.fake.reply('location', () => Promise.resolve(SUMMARY));
      app.fake.reply('locationImports', () => Promise.resolve({ items: [] }));
      await app.user.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.queryByText('The location master did not load again')).toBeNull();
      });
    },
  );

  it('says when the master does not load, and asks again', async () => {
    const app = openMaster({
      path: '/locations',
      replies: {
        location: fails(asleep),
        locationImports: () => Promise.resolve({ items: [] }),
      },
    });
    expect(await screen.findByText('The location master did not load')).toBeInTheDocument();
    expect(screen.getByText('Logistics is not answering.')).toBeInTheDocument();
    app.fake.reply('location', () => Promise.resolve(EMPTY));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Location master' })).toHaveTextContent(
      'No import yet',
    );
  });
});

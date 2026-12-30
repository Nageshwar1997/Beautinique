import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { UiProvider } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { object, string } from 'zod';

import {
  applyServerErrors,
  Form,
  FormError,
  LoadNewValues,
  SubmitButton,
  TextFormField,
  useOpened,
  useZodForm,
} from '../src/index.ts';

interface Shop {
  version: number;
  name: string;
}
const schema = object({ name: string().min(1, 'Write a name.') });
const CHANGED = 'This was changed since you opened it. Load it again.';

/** The server's answer of a call that failed, as the API client gives it. */
class ServerError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** A page that stays open after its save, on a record that others change too. */
function Page({ server }: { server: { shop: Shop; seen: (string | null)[]; fail?: ServerError } }) {
  const [shop, setShop] = useState(server.shop);
  const form = useZodForm(schema, { defaultValues: { name: shop.name } });
  const opened = useOpened({
    form,
    record: shop,
    changeOf: ({ version }) => String(version),
    valuesOf: ({ name }) => ({ name }),
    first: 'name',
    readAgain: () => {
      setShop(server.shop);
      return Promise.resolve();
    },
  });
  return (
    <Form
      form={form}
      onSubmit={async ({ name }) => {
        try {
          const after = await opened.send((seen) => {
            server.seen.push(seen);
            if (server.fail !== undefined) return Promise.reject(server.fail);
            if (seen !== String(server.shop.version)) {
              return Promise.reject(new ServerError('CONFLICT', CHANGED));
            }
            server.shop = { version: server.shop.version + 1, name };
            return Promise.resolve(server.shop);
          });
          setShop(after);
          opened.saved(after);
        } catch (error) {
          if (!(error instanceof Error)) throw error;
          applyServerErrors(form, { message: error.message });
        }
      }}
    >
      <FormError />
      <LoadNewValues load={opened.load} />
      <TextFormField control={form.control} name="name" label="Name" />
      <SubmitButton>Save</SubmitButton>
    </Form>
  );
}

const open = (server: Parameters<typeof Page>[0]['server']) => {
  renderUi(
    <UiProvider motion="partner">
      <Page server={server} />
    </UiProvider>,
  );
  const user = userEvent.setup();
  const name = screen.getByRole('textbox', { name: 'Name' });
  return {
    name,
    async save(text: string) {
      await user.clear(name);
      await user.type(name, text);
      await user.click(screen.getByRole('button', { name: 'Save' }));
    },
    load: () => user.click(screen.getByRole('button', { name: 'Load the new values' })),
  };
};

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('a form that writes a whole record over (D-552 rule 3)', () => {
  it('stays open after a save, and its next save is of what that made', async () => {
    const server = { shop: { version: 1, name: 'Lotus' }, seen: [] as (string | null)[] };
    const page = open(server);
    await page.save('Lotus One');
    await page.save('Lotus Two');
    await waitFor(() => {
      expect(server.seen).toEqual(['1', '2']);
    });
    expect(server.shop).toEqual({ version: 3, name: 'Lotus Two' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('never writes over what another tab saved: what was typed stays till it is loaded', async () => {
    const server = { shop: { version: 1, name: 'Lotus' }, seen: [] as (string | null)[] };
    const page = open(server);
    server.shop = { version: 2, name: 'Theirs' };
    await page.save('Mine');
    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
    expect(server.shop.name).toBe('Theirs');
    expect(page.name).toHaveValue('Mine');
    await page.load();
    expect(page.name).toHaveValue('Theirs');
    expect(page.name).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Load the new values' })).toBeNull();
    await page.save('Mine again');
    await waitFor(() => {
      expect(server.shop).toEqual({ version: 3, name: 'Mine again' });
    });
  });

  it('another failure has nothing to load', async () => {
    const server = {
      shop: { version: 1, name: 'Lotus' },
      seen: [] as (string | null)[],
      fail: new ServerError('SERVICE_UNAVAILABLE', 'Busy right now.'),
    };
    const page = open(server);
    server.shop = { version: 2, name: 'Theirs' };
    await page.save('Mine');
    expect(await screen.findByText('Busy right now.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load the new values' })).toBeNull();
  });
});

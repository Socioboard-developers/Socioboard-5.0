// The Accounts page's Link shortener tab (P3-F4): connect Bitly, auto-shorten on and off,
// disconnect, coming back from Bitly's sign-in, and who sees the tab.
import type { Shortener } from '@socioboard/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { halden, meWith, mockServer, renderApp, type Handler } from '../../../testing/render';
import { browser } from '../api';

const WID = halden.workspace.id;
const BASE = `/api/v1/workspaces/${WID}`;
const SHORTENER = `${BASE}/shortener`;
type Reply = [number, unknown];

const BITLY: Shortener = {
  provider: 'bitly',
  accountName: 'haldencoffee',
  domain: 'bit.ly',
  autoShorten: false,
  connectedBy: { id: '01a0d816-827a-74d6-a46e-409c7db36f92', name: 'Mira Halden' },
  connectedAt: '2026-12-20T10:00:00.000Z',
};

const server = (role: string, handlers: Record<string, Reply | Handler>) =>
  mockServer({
    'GET /api/v1/auth/options': [200, { socialProviders: [], emailVerificationRequired: true }],
    'GET /api/v1/me': [200, meWith({ memberships: [{ ...halden, role }], activeWorkspaceId: WID })],
    'GET /api/v1/networks': [200, { items: [] }],
    [`GET ${BASE}/accounts`]: [200, { items: [] }],
    [`GET ${BASE}/connections`]: [200, { items: [] }],
    ...handlers,
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('link shortener tab', () => {
  it('an admin connects Bitly: it leaves for Bitly’s sign-in', async () => {
    const assign = vi.fn();
    vi.spyOn(browser, 'assign').mockImplementation(assign);
    server('owner', {
      [`GET ${SHORTENER}`]: [200, { available: true, shortener: null }],
      [`POST ${SHORTENER}/connect/bitly`]: [
        200,
        { authUrl: 'https://bitly.com/oauth/authorize?state=s' },
      ],
    });
    renderApp('/w/halden/accounts?tab=shortener');
    const user = userEvent.setup();
    expect(await screen.findByText('No link shortener yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Connect Bitly' }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith('https://bitly.com/oauth/authorize?state=s');
    });
  });

  it('wrong Bitly keys: says so and stays here, instead of Bitly’s error page', async () => {
    const assign = vi.fn();
    vi.spyOn(browser, 'assign').mockImplementation(assign);
    server('owner', {
      [`GET ${SHORTENER}`]: [200, { available: true, shortener: null }],
      [`POST ${SHORTENER}/connect/bitly`]: [
        503,
        {
          error: {
            code: 'SHORTENER_KEYS_INVALID',
            message: 'The shortener refused this server’s keys',
          },
        },
      ],
    });
    renderApp('/w/halden/accounts?tab=shortener');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Connect Bitly' }));
    expect(
      await screen.findByText(/Bitly didn’t accept this server’s Bitly keys/),
    ).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Connect Bitly' })).toBeEnabled();
  });

  it('says so when this server has no Bitly keys', async () => {
    server('owner', { [`GET ${SHORTENER}`]: [200, { available: false, shortener: null }] });
    renderApp('/w/halden/accounts?tab=shortener');
    expect(await screen.findByText('Link shortening isn’t set up')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect Bitly' })).not.toBeInTheDocument();
  });

  it('turns auto-shorten on, and disconnects after confirming', async () => {
    let shortener: Shortener | null = BITLY;
    const calls = server('admin', {
      [`GET ${SHORTENER}`]: () => [200, { available: true, shortener }],
      [`PATCH ${SHORTENER}`]: ({ body }) => {
        shortener = { ...BITLY, ...(body as object) };
        return [200, shortener];
      },
      [`DELETE ${SHORTENER}`]: () => {
        shortener = null;
        return [204, undefined];
      },
    });
    renderApp('/w/halden/accounts?tab=shortener');
    const user = userEvent.setup();
    expect(await screen.findByText('Bitly · haldencoffee')).toBeInTheDocument();
    expect(screen.getByText(/Short links on bit\.ly/)).toBeInTheDocument();

    const toggle = screen.getByRole('switch', { name: 'Shorten links when posts go out' });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    expect(calls.find((c) => c.key === `PATCH ${SHORTENER}`)?.body).toEqual({ autoShorten: true });

    await user.click(screen.getByRole('button', { name: 'Disconnect' }));
    const dialog = await screen.findByRole('dialog', { name: 'Disconnect haldencoffee?' });
    await user.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('No link shortener yet')).toBeInTheDocument();
  });

  it('Bitly’s sign-in comes back to the tab with what happened', async () => {
    server('owner', { [`GET ${SHORTENER}`]: [200, { available: true, shortener: BITLY }] });
    renderApp('/w/halden/accounts/shortener?result=connected');
    expect(
      await screen.findByText('Connected haldencoffee. You can shorten links in the composer now.'),
    ).toBeInTheDocument();
  });

  it('disconnecting clears the "Connected" notice from the sign-in', async () => {
    let shortener: Shortener | null = BITLY;
    server('owner', {
      [`GET ${SHORTENER}`]: () => [200, { available: true, shortener }],
      [`DELETE ${SHORTENER}`]: () => {
        shortener = null;
        return [204, undefined];
      },
    });
    renderApp('/w/halden/accounts/shortener?result=connected');
    const user = userEvent.setup();
    const notice = 'Connected haldencoffee. You can shorten links in the composer now.';
    expect(await screen.findByText(notice)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Disconnect' }));
    const dialog = await screen.findByRole('dialog', { name: 'Disconnect haldencoffee?' });
    await user.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('No link shortener yet')).toBeInTheDocument();
    // Its text falls back to "Bitly" once the account is gone, so match either name.
    expect(screen.queryByText(/You can shorten links in the composer now/)).not.toBeInTheDocument();
  });

  it('a failed sign-in shows a readable message, never the code from the URL', async () => {
    server('owner', { [`GET ${SHORTENER}`]: [200, { available: true, shortener: null }] });
    renderApp('/w/halden/accounts/shortener?error=<b>made-up</b>');
    expect(
      await screen.findByText('Bitly didn’t answer as expected. Try again in a moment.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/made-up/)).not.toBeInTheDocument();
  });

  it('people who can’t connect accounts don’t get the tab', async () => {
    server('editor', {});
    renderApp('/w/halden/accounts?tab=shortener');
    expect(await screen.findByRole('link', { name: 'Groups' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Link shortener' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Bitly/)).not.toBeInTheDocument();
  });
});

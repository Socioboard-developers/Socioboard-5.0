// "Shorten links" in the composer (P3-F4): links in the text become the workspace's short links
// in place; hidden without a shortener; a refused Bitly connection says what to do.
import type { Network, SocialAccount } from '@socioboard/contracts';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { halden, meWith, mockServer, renderApp, type Handler } from '../../../testing/render';

const WID = halden.workspace.id;
const BASE = `/api/v1/workspaces/${WID}`;
type Reply = [number, unknown];

const FACEBOOK = {
  id: 'facebook_page',
  displayName: 'Facebook',
  capabilities: { postTypes: ['text', 'link'], firstComment: true, altText: true },
  rules: {
    maxChars: 63206,
    maxHashtags: null,
    maxMentions: null,
    media: { required: false, maxItems: 10 },
    links: 'card',
  },
  preview: {
    truncateAt: 480,
    truncateLines: 5,
    captionPosition: 'above_media',
    mediaLayout: 'grid',
    cropAspectRatio: null,
    linkCard: true,
  },
  logins: [{ provider: 'facebook', supportsAccountSelection: false }],
} as unknown as Network;

const FB: SocialAccount = {
  id: '01a0d816-827a-74d6-a46e-409c7db31001',
  network: 'facebook_page',
  displayName: 'Halden Coffee',
  username: null,
  avatarUrl: null,
  status: 'active',
  connection: null,
  connectedBy: null,
  createdAt: '2026-09-28T10:00:00.000Z',
};

const SHORTENER = {
  provider: 'bitly',
  accountName: 'haldencoffee',
  domain: 'bit.ly',
  autoShorten: false,
  connectedBy: null,
  connectedAt: '2026-12-20T10:00:00.000Z',
};

const server = (handlers: Record<string, Reply | Handler>) =>
  mockServer({
    'GET /api/v1/auth/options': [200, { socialProviders: [], emailVerificationRequired: true }],
    'GET /api/v1/me': [
      200,
      meWith({ memberships: [{ ...halden, role: 'owner' }], activeWorkspaceId: WID }),
    ],
    'GET /api/v1/networks': [200, { items: [FACEBOOK] }],
    [`GET ${BASE}/accounts`]: [200, { items: [FB] }],
    [`GET ${BASE}/labels`]: [200, { items: [] }],
    [`POST ${BASE}/posts/validate`]: ({ body }) => [
      200,
      {
        issues: [],
        targets: (body as { targets: { accountId: string }[] }).targets.map((t) => ({
          accountId: t.accountId,
          network: 'facebook_page',
          issues: [],
        })),
      },
    ],
    ...handlers,
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('shorten links', () => {
  it('shortens each link in the text where it sits', async () => {
    const calls = server({
      [`GET ${BASE}/shortener`]: [200, { available: true, shortener: SHORTENER }],
      [`POST ${BASE}/shortlinks`]: ({ body }) => {
        const { url } = body as { url: string };
        const code = url.includes('menu') ? 'm' : 'o';
        return [
          200,
          {
            id: `01a0d816-827a-74d6-a46e-409c7db3800${code === 'm' ? '1' : '2'}`,
            longUrl: url,
            shortUrl: `https://bit.ly/${code}`,
            provider: 'bitly',
            createdAt: '2026-12-24T10:00:00.000Z',
          },
        ];
      },
    });
    renderApp('/w/halden/compose');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Halden Coffee, Facebook' }));
    const text = screen.getByRole('textbox', { name: 'Text' });
    // Nothing to shorten yet.
    await user.type(text, 'New menu');
    expect(screen.queryByRole('button', { name: /Shorten/ })).not.toBeInTheDocument();

    await user.type(text, ': https://halden.coffee/menu. Order at https://order.test/x');
    await user.click(await screen.findByRole('button', { name: 'Shorten 2 links' }));
    await waitFor(() => {
      expect(text).toHaveValue('New menu: https://bit.ly/m. Order at https://bit.ly/o');
    });
    expect(calls.filter((c) => c.key === `POST ${BASE}/shortlinks`).map((c) => c.body)).toEqual([
      { url: 'https://halden.coffee/menu' },
      { url: 'https://order.test/x' },
    ]);
    // Already short: nothing left to offer.
    expect(screen.queryByRole('button', { name: /Shorten/ })).not.toBeInTheDocument();
  });

  it('is not offered without a shortener', async () => {
    server({});
    renderApp('/w/halden/compose');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Halden Coffee, Facebook' }));
    await user.type(screen.getByRole('textbox', { name: 'Text' }), 'https://halden.coffee');
    expect(screen.queryByRole('button', { name: /Shorten/ })).not.toBeInTheDocument();
  });

  it('a refused Bitly connection leaves the link and says who fixes it', async () => {
    server({
      [`GET ${BASE}/shortener`]: [200, { available: true, shortener: SHORTENER }],
      [`POST ${BASE}/shortlinks`]: [
        409,
        { error: { code: 'SHORTENER_REAUTH_REQUIRED', message: 'connect again' } },
      ],
    });
    renderApp('/w/halden/compose');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Halden Coffee, Facebook' }));
    const text = screen.getByRole('textbox', { name: 'Text' });
    await user.type(text, 'https://halden.coffee');
    await user.click(await screen.findByRole('button', { name: 'Shorten link' }));
    expect(
      await screen.findByText(/Bitly no longer accepts this workspace’s connection/),
    ).toBeInTheDocument();
    expect(text).toHaveValue('https://halden.coffee');
  });
});

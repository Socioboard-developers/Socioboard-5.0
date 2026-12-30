import type { ShortenerProvider } from '@socioboard/contracts';

/** Events the shortlinks module emits (audit). */
export interface ShortenerEvents extends Record<string, unknown> {
  /** Connected, or connected again (`reconnected`: it replaced the workspace's earlier one). */
  'shortener.connected': {
    workspaceId: string;
    userId: string;
    provider: ShortenerProvider;
    accountName: string;
    reconnected: boolean;
  };
  'shortener.updated': { workspaceId: string; userId: string; autoShorten: boolean };
  'shortener.disconnected': { workspaceId: string; userId: string; provider: ShortenerProvider };
}

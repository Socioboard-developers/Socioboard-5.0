import { apiRoutes, type Shortener, type ShortenerConnectResult } from '@socioboard/contracts';
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Skeleton,
  Switch,
  toast,
} from '@socioboard/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, RefreshCw, Unlink } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { errorMessage } from '../../../lib/i18n';
import { useWorkspace } from '../../../lib/workspace';
import { accountKeys, shortenerQuery, startShortenerConnect } from '../api';
import { shortenerErrorText } from '../errors';

/**
 * The Accounts page's Link shortener tab (P3-F4, docs/frontend/areas/accounts.md): connect the
 * workspace's Bitly account and choose whether links are shortened when a post goes out.
 * `result` / `error` come back from Bitly's sign-in (`/w/:slug/accounts/shortener`).
 */
export function ShortenerTab({
  canManage,
  result,
  error,
  onDismissNotice,
}: {
  canManage: boolean;
  result: ShortenerConnectResult | undefined;
  error: string | undefined;
  onDismissNotice: () => void;
}) {
  const { t } = useTranslation('accounts');
  const { workspace } = useWorkspace();
  const shortener = useQuery(shortenerQuery(workspace.id));
  const [connecting, setConnecting] = useState(false);

  const connect = async () => {
    setConnecting(true);
    try {
      await startShortenerConnect(workspace.id, 'bitly');
    } catch (err) {
      toast.error(errorMessage(err));
      setConnecting(false);
    }
  };

  let body;
  if (shortener.isPending) {
    body = <Skeleton className="rounded-pane h-36" />;
  } else if (shortener.isError) {
    body = (
      <EmptyState
        title={t('shortener.loadError')}
        action={<Button onClick={() => void shortener.refetch()}>{t('retry')}</Button>}
      />
    );
  } else if (shortener.data.shortener) {
    body = (
      <ConnectedCard
        shortener={shortener.data.shortener}
        canManage={canManage}
        // Reconnecting needs the server's keys, like connecting.
        canReconnect={shortener.data.available}
        connecting={connecting}
        onReconnect={() => void connect()}
        // The "Connected …" notice from the sign-in no longer holds once it's disconnected.
        onDisconnected={onDismissNotice}
      />
    );
  } else if (!shortener.data.available) {
    body = (
      <EmptyState
        icon={<Link2 aria-hidden="true" />}
        title={t('shortener.unavailable.title')}
        description={t('shortener.unavailable.body')}
      />
    );
  } else {
    body = (
      <EmptyState
        icon={<Link2 aria-hidden="true" />}
        title={t('shortener.empty.title')}
        description={t('shortener.empty.body')}
        action={
          <Button variant="primary" loading={connecting} onClick={() => void connect()}>
            {t('shortener.connect')}
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {result && (
        <Banner tone="info" onDismiss={onDismissNotice} dismissLabel={t('connectError.dismiss')}>
          {t(`shortener.result.${result}`, {
            name: shortener.data?.shortener?.accountName ?? 'Bitly',
          })}
        </Banner>
      )}
      {error && (
        <Banner tone="danger" onDismiss={onDismissNotice} dismissLabel={t('connectError.dismiss')}>
          <strong className="font-semibold">{t('shortener.error.title')}.</strong>{' '}
          {shortenerErrorText(error)}
        </Banner>
      )}
      <p className="text-ink-2 max-w-prose text-sm">{t('shortener.intro')}</p>
      {body}
    </div>
  );
}

function ConnectedCard({
  shortener,
  canManage,
  canReconnect,
  connecting,
  onReconnect,
  onDisconnected,
}: {
  shortener: Shortener;
  canManage: boolean;
  canReconnect: boolean;
  connecting: boolean;
  onReconnect: () => void;
  onDisconnected: () => void;
}) {
  const { t } = useTranslation('accounts');
  const { workspace } = useWorkspace();
  const queryClient = useQueryClient();
  const switchId = useId();
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: accountKeys.shortener(workspace.id) });

  const setAutoShorten = async (autoShorten: boolean) => {
    setSaving(true);
    try {
      const updated = await api(apiRoutes.shortlinks.updateShortener, {
        params: { workspaceId: workspace.id },
        body: { autoShorten },
      });
      queryClient.setQueryData(accountKeys.shortener(workspace.id), (prev) =>
        prev ? { ...prev, shortener: updated } : prev,
      );
      toast.success(t(autoShorten ? 'shortener.auto.on' : 'shortener.auto.off'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="bg-chip text-ink-2 flex size-10 shrink-0 items-center justify-center rounded-xl">
            <Link2 className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-ink truncate text-sm font-semibold">
              {t(`shortener.providers.${shortener.provider}`)} · {shortener.accountName}
            </h2>
            <p className="text-ink-3 text-xs">
              {t('shortener.domain', { domain: shortener.domain })} ·{' '}
              {shortener.connectedBy
                ? t('account.connectedBy', {
                    name: shortener.connectedBy.name,
                    date: formatDate(shortener.connectedAt),
                  })
                : t('account.connectedOn', { date: formatDate(shortener.connectedAt) })}
            </p>
          </div>
        </div>
        {canManage && (
          <div className="flex shrink-0 gap-1">
            {canReconnect && (
              <Button size="sm" variant="ghost" loading={connecting} onClick={onReconnect}>
                <RefreshCw aria-hidden="true" />
                {t('shortener.reconnect')}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDisconnecting(true);
              }}
            >
              <Unlink aria-hidden="true" />
              {t('shortener.disconnect')}
            </Button>
          </div>
        )}
      </div>
      <div className="border-hair flex items-start gap-3 border-t pt-4">
        <Switch
          id={switchId}
          checked={shortener.autoShorten}
          disabled={!canManage || saving}
          onCheckedChange={(on) => void setAutoShorten(on)}
          aria-describedby={`${switchId}-hint`}
        />
        <div className="flex flex-col gap-0.5">
          <label
            htmlFor={switchId}
            className={
              canManage
                ? 'text-ink cursor-pointer text-sm font-medium'
                : 'text-ink cursor-not-allowed text-sm font-medium'
            }
          >
            {t('shortener.auto.label')}
          </label>
          <p id={`${switchId}-hint`} className="text-ink-3 text-xs">
            {t('shortener.auto.hint')}
          </p>
        </div>
      </div>
      {canManage && (
        <ConfirmDialog
          open={disconnecting}
          onOpenChange={setDisconnecting}
          tone="danger"
          title={t('shortener.disconnectTitle', { name: shortener.accountName })}
          description={t('shortener.disconnectBody')}
          confirmLabel={t('shortener.disconnect')}
          cancelLabel={t('cancel')}
          errorMessage={errorMessage}
          onConfirm={async () => {
            await api(apiRoutes.shortlinks.disconnectShortener, {
              params: { workspaceId: workspace.id },
            });
            setDisconnecting(false);
            onDisconnected();
            toast.success(t('shortener.disconnected', { name: shortener.accountName }));
            await refresh();
          }}
        />
      )}
    </Card>
  );
}

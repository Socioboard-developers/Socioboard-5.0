import { Button, networkName } from '@socioboard/ui';
import { Link } from '@tanstack/react-router';
import { AtSign, CircleCheck, ClipboardList, Link2Off, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { relativeTime } from '../../../lib/format';
import { useNow } from '../../../lib/use-now';
import { useWorkspace } from '../../../lib/workspace';
import { useOpenNotification } from '../../notifications';
import { useAttention } from '../data';
import { HOME_LIST_MAX } from '../model';
import {
  ActionRow,
  HomeSection,
  IconBadge,
  SectionEmpty,
  SectionError,
  SectionSkeleton,
} from './section';

/**
 * What the reader can fix or decide now: deliveries that failed, accounts to sign in again, posts
 * waiting for their approval (one row for all of them) and comments that mention them. Each row's
 * button opens where it's dealt with.
 */
export function NeedsAttention() {
  const { t, i18n } = useTranslation('home');
  const { workspace } = useWorkspace();
  const now = useNow();
  const open = useOpenNotification();
  const slug = workspace.slug;
  const a = useAttention();

  if (a.loading) {
    return (
      <HomeSection title={t('attention.title')}>
        <SectionSkeleton rows={3} />
      </HomeSection>
    );
  }

  const posts = a.posts.slice(0, HOME_LIST_MAX);
  const reconnect = a.reconnect.slice(0, HOME_LIST_MAX);
  const mentioned = a.mentioned.slice(0, HOME_LIST_MAX);
  const [oldest] = a.waiting;
  const rows = posts.length + reconnect.length + (oldest ? 1 : 0) + mentioned.length;
  const ago = (iso: string) => relativeTime(iso, now, i18n.language);

  let reviewers = '';
  if (oldest) {
    const names = [
      ...new Set(a.waiting.flatMap((r) => (r.submittedBy ? [r.submittedBy.name] : []))),
    ];
    reviewers =
      names.length === 1
        ? t('attention.from', { name: names[0] })
        : names.length === 2
          ? t('attention.fromTwo', { first: names[0], second: names[1] })
          : names.length > 2
            ? t('attention.fromMany', { count: names.length })
            : '';
  }

  return (
    <HomeSection title={t('attention.title')} count={rows > 0 ? String(rows) : undefined}>
      {rows === 0 && !a.broken ? (
        <SectionEmpty
          icon={CircleCheck}
          tone="success"
          title={t('attention.allClear')}
          hint={t('attention.nothing')}
        />
      ) : (
        <ul className="flex flex-col">
          {posts.map((p) => {
            const text = p.text.trim() || t('attention.noText');
            const networks = [
              ...new Set(
                p.targets.filter((x) => x.status === 'failed').map((x) => x.account.network),
              ),
            ];
            const [network] = networks;
            return (
              <ActionRow
                key={`post-${p.id}`}
                icon={<IconBadge icon={TriangleAlert} tone="danger" />}
                title={
                  networks.length === 1 && network
                    ? t('attention.failedOn', { network: networkName(network) })
                    : t('attention.failed')
                }
                detail={t('attention.quote', { text })}
                action={
                  <Button asChild size="sm">
                    <Link
                      to="/w/$slug/posts/$postId"
                      params={{ slug, postId: p.id }}
                      aria-label={t('attention.retryLabel', { text })}
                    >
                      {t('attention.retryAction')}
                    </Link>
                  </Button>
                }
              />
            );
          })}
          {reconnect.map((acc) => (
            <ActionRow
              key={`account-${acc.id}`}
              icon={<IconBadge icon={Link2Off} tone="warning" />}
              title={t('attention.reconnect', { account: acc.displayName })}
              detail={t('attention.paused', { network: networkName(acc.network) })}
              action={
                <Button asChild size="sm">
                  <Link
                    to="/w/$slug/accounts"
                    params={{ slug }}
                    aria-label={t('attention.reconnectLabel', { account: acc.displayName })}
                  >
                    {t('attention.reconnectAction')}
                  </Link>
                </Button>
              }
            />
          ))}
          {oldest && (
            <ActionRow
              icon={<IconBadge icon={ClipboardList} tone="violet" />}
              title={t('attention.reviews', {
                count: a.waiting.length,
                more: a.moreWaiting ? '+' : '',
              })}
              detail={[reviewers, ago(oldest.submittedAt)].filter(Boolean).join(' · ')}
              action={
                <Button asChild size="sm">
                  <Link to="/w/$slug/approvals" params={{ slug }} search={{ post: oldest.post.id }}>
                    {t('attention.reviewAction')}
                  </Link>
                </Button>
              }
            />
          )}
          {mentioned.map((n) => {
            const actor = typeof n.params.actor === 'string' ? n.params.actor : '';
            const title = actor
              ? t('attention.mentioned', { actor })
              : t('attention.mentionedSomeone');
            return (
              <ActionRow
                key={`mention-${n.id}`}
                icon={<IconBadge icon={AtSign} tone="violet" />}
                title={title}
                detail={ago(n.createdAt)}
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      open(n);
                    }}
                    aria-label={t('attention.replyLabel', { title })}
                  >
                    {t('attention.replyAction')}
                  </Button>
                }
              />
            );
          })}
          {a.broken && (
            <li className="pt-2">
              <SectionError onRetry={() => void a.broken?.refetch()} />
            </li>
          )}
        </ul>
      )}
    </HomeSection>
  );
}

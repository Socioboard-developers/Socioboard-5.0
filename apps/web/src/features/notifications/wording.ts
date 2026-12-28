import { NetworkId, type Notification } from '@socioboard/contracts';
import { networkName } from '@socioboard/ui';
import { useTranslation } from 'react-i18next';

/** How important a notification is: failures interrupt (a toast), the rest wait in the bell. */
export const URGENT = new Set<Notification['type']>(['publish_failed', 'account_reauth_required']);

/**
 * A notification in the reader's language, from its type and params (docs/frontend/areas/
 * notifications.md); the server's English `title` and `body` stand in for a type this version
 * doesn't know, or params it can't read. The body is the network's own reason where there is one.
 */
export function useNotificationWording() {
  const { t } = useTranslation('notifications');
  return (n: Notification): { title: string; body: string } => {
    const network = NetworkId.safeParse(n.params.network);
    const name = network.success ? networkName(network.data) : null;
    // Who acted, for review and comment notifications.
    const actor = typeof n.params.actor === 'string' ? n.params.actor : null;
    switch (n.type) {
      case 'publish_failed':
        return name
          ? { title: t('types.publish_failed.title', { network: name }), body: n.body }
          : n;
      case 'post_published':
        return name
          ? {
              title: t('types.post_published.title', { network: name }),
              body: t('types.post_published.body', { network: name }),
            }
          : n;
      case 'account_reauth_required': {
        const account = typeof n.params.account === 'string' ? n.params.account : null;
        return account
          ? { title: t('types.account_reauth_required.title', { account }), body: n.body }
          : n;
      }
      case 'review_requested':
        return actor
          ? {
              title: t('types.review_requested.title', { actor }),
              body: n.params.afterEdit
                ? t('types.review_requested.bodyAfterEdit')
                : t('types.review_requested.body'),
            }
          : n;
      case 'post_approved':
      case 'changes_requested':
      case 'mentioned':
        return actor
          ? { title: t(`types.${n.type}.title`, { actor }), body: t(`types.${n.type}.body`) }
          : n;
      case 'post_commented':
        return actor
          ? {
              title: n.params.own
                ? t('types.post_commented.titleOwn', { actor })
                : t('types.post_commented.title', { actor }),
              body: t('types.post_commented.body'),
            }
          : n;
      case 'task_assigned':
      case 'task_completed':
      case 'task_due': {
        // The task's title, shown in the app only (emails leave it out).
        const task = typeof n.params.task === 'string' ? n.params.task : null;
        if (!task || (n.type !== 'task_due' && !actor)) return n;
        return {
          title: t(`types.${n.type}.title`, { actor, task }),
          body: t(`types.${n.type}.body`),
        };
      }
      case 'signin_expiring': {
        // A sign-in that can't be renewed expires within a week, then within a day (P3-B11).
        const login = typeof n.params.login === 'string' ? n.params.login : null;
        const accounts = typeof n.params.accounts === 'number' ? n.params.accounts : null;
        if (!login || !name || accounts === null) return n;
        return {
          title: t(
            n.params.stage === 'day'
              ? 'types.signin_expiring.titleDay'
              : 'types.signin_expiring.title',
            { network: name, login },
          ),
          body: t('types.signin_expiring.body', { count: accounts }),
        };
      }
      default:
        return n;
    }
  };
}

import { apiRoutes } from '@socioboard/contracts';
import { Button, toast } from '@socioboard/ui';
import { useQuery } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../lib/api';
import { errorMessage } from '../../../lib/i18n';
import { useWorkspace } from '../../../lib/workspace';
import { shortenerQuery } from '../../accounts';
import { linksToShorten, replaceLinks } from '../links';

/**
 * "Shorten links" under a text box (P3-F4): each link in `text` becomes the workspace's short link,
 * in place. Shown only when a shortener is connected and the text has a link it hasn't shortened.
 */
export function ShortenLinks({
  text,
  onText,
  disabled = false,
}: {
  text: string;
  onText: (text: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('composer');
  const { workspace } = useWorkspace();
  const shortener = useQuery({ ...shortenerQuery(workspace.id), enabled: !disabled });
  const [busy, setBusy] = useState(false);
  // The text as it is when the answers come back: typing goes on while Bitly is asked.
  const latest = useRef(text);
  useEffect(() => {
    latest.current = text;
  }, [text]);

  const connection = shortener.data?.shortener;
  if (disabled || !connection) return null;
  const links = linksToShorten(text, connection.domain);
  if (links.length === 0 && !busy) return null;

  const shorten = async () => {
    setBusy(true);
    const short = new Map<string, string>();
    let failure: unknown = null;
    for (const url of links) {
      try {
        const link = await api(apiRoutes.shortlinks.shortenLink, {
          params: { workspaceId: workspace.id },
          body: { url },
        });
        short.set(url, link.shortUrl);
      } catch (err) {
        // The rest would most likely fail the same way (a refused token, Bitly down).
        failure = err;
        break;
      }
    }
    if (short.size > 0) onText(replaceLinks(latest.current, short));
    if (failure) {
      toast.error(errorMessage(failure));
    } else {
      toast.success(t('shorten.done', { count: short.size }));
    }
    setBusy(false);
  };

  return (
    <Button size="sm" variant="ghost" loading={busy} onClick={() => void shorten()}>
      <Link2 aria-hidden="true" />
      {t('shorten.button', { count: links.length })}
    </Button>
  );
}

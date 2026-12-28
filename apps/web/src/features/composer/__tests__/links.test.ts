// The links "Shorten links" finds and replaces (P3-F4): read like the publish job reads them.
import { describe, expect, it } from 'vitest';

import { linkSpans, linksToShorten, replaceLinks } from '../links';

describe('links in a post', () => {
  it('leaves out the punctuation around a link, and keeps brackets the link opened', () => {
    expect(
      linkSpans('See https://halden.coffee/menu. Or (https://x.com/a_(b)).').map((s) => s.url),
    ).toEqual(['https://halden.coffee/menu', 'https://x.com/a_(b)']);
  });

  it('skips links already on the shortener’s domain, and repeats', () => {
    expect(
      linksToShorten('https://halden.coffee https://bit.ly/abc https://halden.coffee', 'bit.ly'),
    ).toEqual(['https://halden.coffee']);
  });

  it('replaces each link where it sits, leaving the rest of the text alone', () => {
    const short = new Map([['https://halden.coffee/menu', 'https://bit.ly/m']]);
    expect(replaceLinks('Menu: https://halden.coffee/menu, then https://other.test.', short)).toBe(
      'Menu: https://bit.ly/m, then https://other.test.',
    );
  });
});

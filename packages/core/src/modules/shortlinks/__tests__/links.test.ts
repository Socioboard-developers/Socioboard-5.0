// Finding the links in a post's text for auto-shorten (P3-B8): punctuation around a link stays
// out of it, brackets only when the link opened them.
import { describe, expect, it } from 'vitest';

import { findLinks } from '../service';

describe('findLinks', () => {
  it.each([
    ['Autumn menu: https://priya.cafe/menu', ['https://priya.cafe/menu']],
    ['See https://priya.cafe/menu.', ['https://priya.cafe/menu']],
    ['Book now (https://priya.cafe/book)!', ['https://priya.cafe/book']],
    ['https://en.wikipedia.org/wiki/Chai_(drink)', ['https://en.wikipedia.org/wiki/Chai_(drink)']],
    ['"http://example.com/a?b=1&c=2", then', ['http://example.com/a?b=1&c=2']],
    [
      'Two: https://a.example/x and https://a.example/x2',
      ['https://a.example/x', 'https://a.example/x2'],
    ],
    ['No links here, only priya.cafe and ftp://files.example', []],
    ['http://localhost:3000/health is not a public link', []],
  ])('%s', (text, links) => {
    expect(findLinks(text)).toEqual(links);
  });

  it('skips links longer than a link can be', () => {
    expect(findLinks(`https://example.com/${'a'.repeat(2100)}`)).toEqual([]);
  });
});

import { searchPansouAt } from './pansou.mjs';

export async function searchXbkjz({ q, timeout = 24_000 }) {
  return searchPansouAt({
    q,
    base: 'https://pan.xbkjz.icu',
    timeout,
    sourceId: 'xbkjz',
    res: 'merge',
    limit: 240,
  });
}

import { searchPansouAt } from './pansou.mjs';

export async function searchQlf({ q, timeout = 12_000 }) {
  return searchPansouAt({
    q,
    base: 'https://so.qlf.net.cn',
    timeout,
    sourceId: 'qlf',
    res: 'all',
    limit: 240,
  });
}

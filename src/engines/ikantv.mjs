import {
  cleanTitle,
  fetchJson,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  uniqueBy,
} from '../util.mjs';

const API = 'https://api.naspt.vip/api/open/pansou/search';

export async function searchIkantv({ q, timeout = 10_000 }) {
  const params = new URLSearchParams({ kw: q, limit: '50' });
  const payload = await fetchJson(`${API}?${params.toString()}`, {
    timeout,
    headers: {
      accept: 'application/json, text/plain, */*',
      referer: 'https://api.naspt.vip/',
    },
  });
  if (Number(payload?.code) !== 0) {
    throw new Error(payload?.message || `爱看搜索错误 ${payload?.code}`);
  }
  const rows = [];
  for (const item of Array.isArray(payload?.data) ? payload.data : []) {
    const title = cleanTitle(item.title || '');
    if (!title) continue;
    for (const link of Array.isArray(item.links) ? item.links : []) {
      const share = parseQuarkShare(link.url || '');
      if (!share) continue;
      rows.push({
        title,
        url: share.url,
        passcode: normalizePasscode(link.password || share.passcode || ''),
        source: 'ikantv',
        datetime: normalizeDate(item.datetime || link.datetime || ''),
        size: 0,
        description: cleanTitle(item.content || '').slice(0, 300),
      });
    }
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 80),
    meta: {
      engine: 'ikantv',
      note: '公开聚合接口 · 50 条',
    },
  };
}
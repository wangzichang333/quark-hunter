import {
  cleanTitle,
  fetchJson,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  stripTags,
  uniqueBy,
} from '../util.mjs';

const API = 'https://squark.cc.cd/api/search';

export async function searchQuarkres({ q, timeout = 12_000 }) {
  const params = new URLSearchParams({ kw: q });
  const payload = await fetchJson(`${API}?${params.toString()}`, {
    timeout,
    headers: {
      accept: 'application/json, text/plain, */*',
      referer: 'https://squark.cc.cd/',
    },
  });
  if (Number(payload?.code) !== 200) {
    throw new Error(payload?.message || `QuarkRes 错误 ${payload?.code}`);
  }
  const rows = [];
  for (const item of Array.isArray(payload?.data) ? payload.data : []) {
    const title = cleanTitle(item.title || '');
    if (!title) continue;
    const description = stripTags(item.content || '').slice(0, 260);
    for (const link of Array.isArray(item.links) ? item.links : []) {
      const share = parseQuarkShare(link.url || '');
      if (!share) continue;
      rows.push({
        title,
        url: share.url,
        passcode: normalizePasscode(link.password || share.passcode || ''),
        source: 'quarkres',
        datetime: normalizeDate(item.datetime || link.datetime || ''),
        size: 0,
        description,
      });
    }
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 80),
    meta: {
      engine: 'quarkres',
      note: `实时校验 · 共 ${Number(payload?.total || rows.length)} 条`,
    },
  };
}
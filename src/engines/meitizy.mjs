import {
  cleanTitle,
  fetchJson,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  sleep,
  uniqueBy,
} from '../util.mjs';

const MAX_PAGES = 4;
const PAGE_SIZE = 10;
const PAGE_DELAY = 650;

async function fetchPage(q, page, timeout) {
  const payload = await fetchJson('https://apis.451024.xyz/api/media/search', {
    method: 'POST',
    timeout,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/plain, */*',
      origin: 'https://video.451024.xyz',
      referer: 'https://video.451024.xyz/',
    },
    body: JSON.stringify({ title: q, page, size: PAGE_SIZE }),
  });
  if (!Array.isArray(payload?.data)) {
    throw new Error(payload?.message || payload?.error || 'Meitizy 返回格式异常');
  }
  return payload.data;
}

function mapRow(row) {
  const share = parseQuarkShare(row?.link || '');
  if (!share) return null;
  const title = cleanTitle(row.title || row.name || '')
    .replace(/\*+/g, '')
    .replace(/^\s*(?:名称|标题|片名|资源名称)\s*[:：]\s*/i, '')
    .trim();
  if (!title) return null;
  return {
    title,
    url: share.url,
    passcode: normalizePasscode(row.password || share.passcode || ''),
    source: 'meitizy',
    datetime: normalizeDate(row.created_at || row.createdAt || ''),
    size: Number(row.size || 0),
    description: cleanTitle(row.content || row.description || '').slice(0, 300),
  };
}

export async function searchMeitizy({ q, timeout = 12_000 }) {
  const rows = [];
  const startedAt = Date.now();
  let failures = 0;
  let lastError = '';

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    if (page > 1) await sleep(PAGE_DELAY);
    if (Date.now() - startedAt > 11_000) break;
    let items = [];
    try {
      items = await fetchPage(q, page, Math.min(timeout, 5_000));
    } catch (error) {
      failures += 1;
      lastError = error?.message || '请求失败';
      break;
    }
    if (!items.length) break;
    rows.push(...items.map(mapRow).filter(Boolean));
    if (items.length < PAGE_SIZE) break;
  }

  if (!rows.length && failures) {
    throw new Error(lastError || 'Meitizy 暂时不可用');
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 80),
    meta: {
      engine: 'meitizy',
      note: failures ? `部分分页失败：${lastError}` : `${MAX_PAGES} 页内自动翻页`,
    },
  };
}
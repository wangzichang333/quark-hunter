import {
  cleanTitle,
  fetchJson,
  HttpError,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  uniqueBy,
} from '../util.mjs';

function mapRows(payload) {
  if (!payload?.success) {
    const message = payload?.error?.message || payload?.message || '海搜返回失败';
    const error = new Error(message);
    error.code = payload?.error?.code;
    throw error;
  }
  const items = payload.data?.items || [];
  return items.map((row) => {
    const platform = String(row.platform || '').toLowerCase();
    if (platform && platform !== 'quark' && platform !== 'kuake') return null;
    const code = String(row.share_code || '').trim();
    if (!code) return null;
    const rawUrl = row.share_url || row.url || `https://pan.quark.cn/s/${code}`;
    const share = parseQuarkShare(rawUrl);
    if (!share) return null;
    return {
      title: cleanTitle(row.share_name || row.title || ''),
      url: share.url,
      passcode: normalizePasscode(row.share_pwd || row.password || share.passcode || ''),
      source: 'haisou',
      datetime: normalizeDate(row.share_time || row.created_at || ''),
      size: Number(row.stat_size || 0),
      fileCount: Number(row.stat_file || 0),
    };
  }).filter((row) => row && row.title);
}

export async function searchHaisou({ q, timeout = 15_000 }) {
  let payload;
  try {
    payload = await fetchJson('https://haisou.cc/api/v2/shares/search', {
      method: 'POST',
      timeout,
      headers: {
        'content-type': 'application/json',
        origin: 'https://haisou.cc',
        referer: 'https://haisou.cc/',
      },
      body: JSON.stringify({
        query: q,
        pagination: { page: 1, page_size: 20 },
        filters: { platforms: ['quark'] },
      }),
    });
  } catch (error) {
    if (error instanceof HttpError && error.status === 429) {
      throw new Error('海搜共享出口被限流（429），稍后再试或暂时关闭此源');
    }
    throw error;
  }
  const rows = mapRows(payload);
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 40),
    meta: { engine: 'haisou', note: 'API v2 · 夸克筛选' },
  };
}
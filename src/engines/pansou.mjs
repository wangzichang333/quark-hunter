import {
  cleanTitle,
  fetchJson,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  uniqueBy,
} from '../util.mjs';

const DEFAULT_BASE = 'https://so.252035.xyz';
const NAME_PREFIX = /(?:名称|标题|片名)\s*[:：]\s*([^\n]{2,160})/i;

function unwrap(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('盘搜返回为空');
  if (payload.code !== undefined && Number(payload.code) !== 0) {
    throw new Error(payload.message || `盘搜错误 ${payload.code}`);
  }
  const data = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  if (!Array.isArray(data.merged_by_type?.quark) && !Array.isArray(data.results)) {
    if (!data.merged_by_type && data.total === undefined) throw new Error('盘搜返回格式异常');
  }
  return data;
}

function normalize(value = '') {
  return String(value).replace(/\s+/g, '').toLowerCase();
}

// Telegram 频道的 title 经常被截断，完整名称有时在 content 的“名称：”里。
function resultTitle(result) {
  let title = cleanTitle(result?.title || '');
  const content = String(result?.content || '');
  const match = content.match(NAME_PREFIX);
  if (match) {
    const full = cleanTitle(match[1]);
    if (full) {
      if (!title) {
        title = full;
      } else {
        const a = normalize(title);
        const b = normalize(full);
        if (b.startsWith(a) && b.length > a.length && b.length - a.length <= 30) title = full;
      }
    }
  }
  if (!title) title = cleanTitle(content).slice(0, 160);
  return title;
}

function mergedRows(data, sourceId) {
  const merged = data.merged_by_type || {};
  const rows = Array.isArray(merged.quark) ? merged.quark : [];
  return rows.map((row) => ({
    title: cleanTitle(row.note || row.title || ''),
    url: row.url || '',
    passcode: normalizePasscode(row.password || row.passcode || ''),
    source: row.source ? `${sourceId}:${row.source}` : sourceId,
    datetime: normalizeDate(row.datetime || row.time || ''),
    size: Number(row.size || 0),
  })).filter((row) => row.title && parseQuarkShare(row.url));
}

function detailRows(data, sourceId) {
  const rows = [];
  const list = Array.isArray(data.results) ? data.results : [];
  for (const result of list) {
    const title = resultTitle(result);
    if (!title) continue;
    const links = Array.isArray(result.links) ? result.links : result.url ? [{ url: result.url }] : [];
    const detail = result.source || (result.plugin ? `plugin:${result.plugin}` : result.channel ? `tg:${result.channel}` : '');
    const source = detail ? `${sourceId}:${detail}` : sourceId;
    const datetime = normalizeDate(result.datetime || '');
    const description = cleanTitle(result.content || '').slice(0, 300);
    for (const link of links) {
      const share = parseQuarkShare(link?.url || '');
      if (!share) continue;
      rows.push({
        title,
        url: share.url,
        passcode: normalizePasscode(link.password || link.passcode || share.passcode || ''),
        source,
        datetime,
        size: Number(link.size || 0),
        description,
      });
    }
  }
  return rows;
}

function rowsFrom(data, sourceId) {
  // merged 是服务端整理过的结果，all 是原始结果；两者合并再本地去重。
  // res=merge 会丢弃大量结果，所以默认请求 res=all，这里仍保留 merged 解析。
  return [...mergedRows(data, sourceId), ...detailRows(data, sourceId)];
}

async function query(base, params, timeout) {
  const url = `${base}/api/search?${new URLSearchParams(params).toString()}`;
  const payload = await fetchJson(url, {
    timeout,
    headers: { accept: 'application/json', referer: `${base}/` },
  });
  if (process.env.QH_DEBUG === '1') {
    console.log(
      '[pansou]',
      url,
      'code=',
      payload?.code,
      'total=',
      payload?.data?.total,
      'results=',
      payload?.data?.results?.length,
      'merged=',
      payload?.data?.merged_by_type?.quark?.length,
    );
  }
  return unwrap(payload);
}

export async function searchPansouAt({
  q,
  base = DEFAULT_BASE,
  timeout = 12_000,
  sourceId = 'pansou',
  res = 'all',
  limit = 240,
}) {
  const normalizedBase = String(base || DEFAULT_BASE).replace(/\/+$/, '');
  const errors = [];
  let rows = [];

  try {
    const data = await query(
      normalizedBase,
      { kw: q, res, src: 'all', conc: 20, cloud_types: 'quark' },
      timeout,
    );
    rows = rowsFrom(data, sourceId);
  } catch (error) {
    errors.push(`全量：${error.message}`);
  }

  if (!rows.length) {
    try {
      const data = await query(
        normalizedBase,
        { kw: q, res: 'merge', src: 'tg', cloud_types: 'quark' },
        Math.min(5_000, timeout),
      );
      rows = rowsFrom(data, sourceId);
    } catch (error) {
      errors.push(`TG：${error.message}`);
    }
  }

  if (!rows.length && errors.length) {
    throw new Error(`盘搜暂时不可用（${errors.join('；')}）`);
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, limit),
    meta: {
      engine: sourceId,
      endpoint: normalizedBase,
      note: errors.length ? `部分通道失败：${errors.join('；')}` : '全量结果 · 本地去重',
    },
  };
}

export async function searchPansou({ q, config, timeout = 12_000 }) {
  const base = String(config?.pansouBase || DEFAULT_BASE).replace(/\/+$/, '');
  return searchPansouAt({ q, base, timeout, sourceId: 'pansou' });
}

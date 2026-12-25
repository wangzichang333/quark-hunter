import {
  cleanTitle,
  fetchJson,
  mapLimit,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  uniqueBy,
} from '../util.mjs';

const API = 'https://www.melost.cn/v1/search/disk';
const PAGE_SIZE = 30;
const MAX_PAGES = 8;
const PAGE_CONCURRENCY = 4;

function requestBody(q, page) {
  return {
    page,
    q,
    user: '',
    exact: false,
    user_distinct: false,
    format: [],
    share_time: '',
    share_year: '',
    size: PAGE_SIZE,
    order: '',
    type: '',
    search_ticket: '',
    exclude_user: [],
    adv_params: {
      wechat_pwd: '',
      search_code: '',
      platform: 'pc',
      fp_data: '',
      automated: '0',
    },
  };
}

async function fetchPage(q, page, timeout) {
  const payload = await fetchJson(API, {
    method: 'POST',
    timeout,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/plain, */*',
      origin: 'https://www.melost.cn',
      referer: 'https://www.melost.cn/search',
    },
    body: JSON.stringify(requestBody(q, page)),
  });
  if (Number(payload?.code) !== 200) {
    throw new Error(payload?.msg || `Melost 错误 ${payload?.code}`);
  }
  return Array.isArray(payload?.data?.list) ? payload.data.list : [];
}

function fileSummary(rawFiles) {
  const lines = String(rawFiles || '')
    .replace(/<[^>]+>/g, '')
    .split(/\n+/)
    .map((line) => line.replace(/^(?:file|folder):/i, '').trim())
    .filter(Boolean);
  if (!lines.length) return '';
  return `${lines.slice(0, 2).join(' · ')}${lines.length > 2 ? ` 等 ${lines.length} 个文件` : ''}`;
}

function mapRow(row) {
  const share = parseQuarkShare(row?.link || '');
  if (!share) return null;
  let title = cleanTitle(row.disk_name || row.title || '');
  title = title
    .replace(/^\d{3,}\s*[_-]\s*(?:[A-Z]\s+)?/i, '')
    .replace(/^[A-Z]\s+(?=[\u3400-\u9fff])/, '')
    .replace(/^\d{4}\.\s*/, '')
    .trim();
  if (!title) return null;
  return {
    title,
    url: share.url,
    passcode: normalizePasscode(row.disk_pass || share.passcode || ''),
    source: 'melost',
    datetime: normalizeDate(row.shared_time || ''),
    size: Number(row.size || 0),
    description: fileSummary(row.files),
    channel: 'melost',
  };
}

export async function searchMelost({ q, timeout = 15_000 }) {
  const pages = Array.from({ length: MAX_PAGES }, (_, index) => index + 1);
  const settled = await mapLimit(pages, PAGE_CONCURRENCY, (page) => fetchPage(q, page, timeout));
  const rows = [];
  const errors = [];
  let okPages = 0;
  for (const item of settled) {
    if (Array.isArray(item)) {
      okPages += 1;
      rows.push(...item.map(mapRow).filter(Boolean));
    } else {
      errors.push(item?.error?.message || '请求失败');
    }
  }
  if (!okPages) {
    throw new Error(`影盘社暂时不可用（${errors[0] || '无响应'}）`);
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 240),
    meta: {
      engine: 'melost',
      note: errors.length ? `部分分页失败：${errors[0]}` : `${MAX_PAGES} 页 × ${PAGE_SIZE} 条`,
    },
  };
}
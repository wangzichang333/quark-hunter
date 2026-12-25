import {
  cleanTitle,
  decodeEntities,
  fetchJson,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  uniqueBy,
} from '../util.mjs';

const NEW_API = 'https://www.yunso.net/api/Core/search2';
const OLD_API = 'https://www.yunso.net/api/opensearch.php';
const PAGE_SIZE = 10;
const NEW_PAGE_SIZE = 30;
const XOR_KEY = Buffer.from('pWz1vnL1fTkOvTMW3f9M1jJWfneUIh50', 'utf8');

function decodeYunsoUrl(value = '') {
  const text = decodeEntities(String(value || '').trim());
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  try {
    let decoded = Buffer.from(text, 'base64');
    const direct = decoded.toString('utf8').trim();
    if (/^https?:\/\//i.test(direct)) return direct;
    decoded = Buffer.from(decoded.map((byte, index) => byte ^ XOR_KEY[index % XOR_KEY.length]));
    return decoded.toString('utf8').trim();
  } catch {
    return '';
  }
}

function parseNewHtml(html) {
  const rows = [];
  const regex = /<a[^>]+onclick="open_sid\(this\)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = regex.exec(html))) {
    const tag = match[0];
    const rawUrl = tag.match(/\burl="([^"]*)"/i)?.[1] || '';
    const rawPass = tag.match(/\bpa="([^"]*)"/i)?.[1] || '';
    const url = decodeYunsoUrl(rawUrl).replace(/&amp;/g, '&');
    const share = parseQuarkShare(url);
    if (!share) continue;
    const title = cleanTitle(match[1] || '');
    if (!title) continue;
    const windowText = String(html).slice(Math.max(0, match.index - 300), match.index + 900);
    const dateText = windowText.match(/20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/)?.[0] || '';
    rows.push({
      title,
      url: share.url,
      passcode: normalizePasscode(rawPass || share.passcode || ''),
      source: 'yunso',
      datetime: normalizeDate(dateText),
      size: 0,
    });
  }
  return rows;
}

async function fetchNewPage(q, page, timeout, limit = PAGE_SIZE) {
  const params = new URLSearchParams({
    requestID: '',
    mode: '90002',
    scope_content: '0',
    stype: '',
    wd: q,
    uk: '',
    page: String(page),
    limit: String(limit),
    screen_filetype: '',
  });
  const payload = await fetchJson(`${NEW_API}?${params.toString()}`, {
    method: 'POST',
    timeout,
    headers: {
      accept: 'application/json, text/plain, */*',
      origin: 'https://www.yunso.net',
      referer: `https://www.yunso.net/index/user/s?wd=${encodeURIComponent(q)}`,
      'x-requested-with': 'XMLHttpRequest',
    },
  });
  if (Number(payload?.code) !== 0) {
    throw new Error(payload?.msg || `小云错误 ${payload?.code}`);
  }
  const html = typeof payload?.data === 'string' ? payload.data : '';
  return { rows: parseNewHtml(html), rawLength: html.length };
}

async function fetchOld(q, timeout, page = 1) {
  const params = new URLSearchParams({ wd: q, mode: '90001', page: String(page) });
  const payload = await fetchJson(`${OLD_API}?${params.toString()}`, {
    timeout,
    headers: {
      referer: 'https://www.yunso.net/',
      accept: 'application/json, text/plain, */*',
    },
  });
  if (payload?.code !== undefined && Number(payload.code) !== 0) {
    throw new Error(payload?.msg || payload?.message || `小云错误 ${payload?.code}`);
  }
  return (Array.isArray(payload?.Data) ? payload.Data : []).map((row) => {
    const share = parseQuarkShare(row.Scrurl || '');
    if (!share) return null;
    const title = cleanTitle(row.ScrName || '');
    if (!title) return null;
    return {
      title,
      url: share.url,
      passcode: normalizePasscode(row.Scrpass || share.passcode || ''),
      source: 'yunso',
      datetime: normalizeDate(row.addtime || ''),
      size: Number(row.Scrsize || 0),
    };
  }).filter(Boolean);
}

export async function searchYunso({ q, timeout = 10_000 }) {
  const limit = Math.min(timeout, 8_500);
  const settled = await Promise.allSettled([
    fetchNewPage(q, 1, limit, NEW_PAGE_SIZE),
    fetchOld(q, limit, 1),
    fetchOld(q, limit, 2),
  ]);
  const rows = [];
  const errors = [];
  for (const item of settled) {
    if (item.status === 'fulfilled') {
      rows.push(...(Array.isArray(item.value) ? item.value : item.value.rows));
    } else {
      errors.push(item.reason?.message || '请求失败');
    }
  }
  if (!rows.length && errors.length) {
    throw new Error(`小云搜索暂时不可用（${errors[0]}）`);
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 80),
    meta: {
      engine: 'yunso',
      note: unique.length >= 20 ? '新版 30 条 + 旧版双页' : '新版 + 旧版兜底',
    },
  };
}
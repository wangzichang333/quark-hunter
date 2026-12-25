import {
  cleanTitle,
  fetchJson,
  fetchText,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  uniqueBy,
} from '../util.mjs';

const SEARCH_URL = 'https://gugeso.com/api/other/web_search';
const DECRYPT_URL = 'https://gugeso.com/api/other/decrypt_urls';
const PAGE_HEADERS = {
  accept: 'text/event-stream',
  referer: 'https://gugeso.com/',
  origin: 'https://gugeso.com',
};

function parseSse(text) {
  const rows = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const value = JSON.parse(payload);
      if (value && typeof value === 'object') rows.push(value);
    } catch {
      // 单个事件坏掉时继续读后面的。
    }
  }
  return rows;
}

function validDate(value) {
  const date = normalizeDate(value);
  return date && Number(date.slice(0, 4)) >= 2000 ? date : '';
}

function decryptUrlRows(events, decrypted) {
  const rows = [];
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    const share = parseQuarkShare(decrypted[index] || '');
    if (!share) continue;
    const title = cleanTitle(event.title || '');
    if (!title) continue;
    rows.push({
      title,
      url: share.url,
      passcode: normalizePasscode(share.passcode || ''),
      source: 'gugeso',
      datetime: validDate(event.datetime),
      size: 0,
      description: '',
    });
  }
  return rows;
}

export async function searchGugeso({ q, timeout = 12_000 }) {
  const searchTimeout = Math.max(3_000, Math.min(timeout, 9_000));
  const params = new URLSearchParams({ title: q, is_type: '0' });
  const sse = await fetchText(`${SEARCH_URL}?${params.toString()}`, {
    timeout: searchTimeout,
    headers: PAGE_HEADERS,
  });
  const events = parseSse(sse).filter((item) => item && item.url);
  if (!events.length) {
    return {
      results: [],
      meta: { engine: 'gugeso', note: '没有返回结果' },
    };
  }

  const encrypted = events.map((item) => String(item.url));
  const payload = await fetchJson(DECRYPT_URL, {
    method: 'POST',
    timeout: Math.max(3_000, Math.min(6_000, timeout)),
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      referer: 'https://gugeso.com/',
      origin: 'https://gugeso.com',
    },
    body: JSON.stringify({ urls: encrypted }),
  });
  const decrypted = payload?.data?.urls;
  if (!Array.isArray(decrypted)) {
    throw new Error(payload?.message || '谷哥搜解密格式异常');
  }
  const rows = uniqueBy(
    decryptUrlRows(events, decrypted),
    (row) => parseQuarkShare(row.url)?.pwdId,
  );
  return {
    results: rows.slice(0, 30),
    meta: {
      engine: 'gugeso',
      note: decrypted.length < encrypted.length ? '部分链接解密失败' : 'SSE 搜索 · 批量解密',
    },
  };
}

import crypto from 'node:crypto';

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export class HttpError extends Error {
  constructor(message, { status = 0, url = '', body = '' } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchText(url, options = {}) {
  const timeout = options.timeout ?? 20_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = {
    'user-agent': USER_AGENT,
    'accept-language': 'zh-CN,zh;q=0.9,en;q=0.6',
    ...(options.headers || {}),
  };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      throw new HttpError(`HTTP ${response.status}`, {
        status: response.status,
        url,
        body: text.slice(0, 500),
      });
    }
    return text;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new HttpError(`请求超时（${Math.round(timeout / 1000)} 秒）`, { url });
    }
    if (error instanceof HttpError) throw error;
    throw new HttpError(error?.message || '网络请求失败', { url });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url, options = {}) {
  const text = await fetchText(url, {
    ...options,
    headers: {
      accept: 'application/json, text/plain, */*',
      ...(options.headers || {}),
    },
  });
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError('接口返回的不是 JSON', {
      status: 200,
      url,
      body: text.slice(0, 300),
    });
  }
}

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  middot: '·',
};

export function decodeEntities(value = '') {
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    const key = entity.toLowerCase();
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITY_MAP[key] ?? match;
  });
}

export function stripTags(value = '') {
  return decodeEntities(
    String(value)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanTitle(value = '') {
  return stripTags(value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

export function getLdJsonBlocks(html = '') {
  const blocks = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html))) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) blocks.push(...parsed);
      else blocks.push(parsed);
    } catch {
      // 忽略坏 JSON。
    }
  }
  return blocks;
}

const QUARK_SHARE_RE = /(?:https?:)?\/\/(?:www\.)?pan\.quark\.cn\/s\/([0-9A-Za-z]+)(?:\?[^\s"'<>]*)?/gi;
const BARE_QUARK_RE = /pan\.quark\.cn\/s\/([0-9A-Za-z]+)(?:\?[^\s"'<>]*)?/gi;

export function normalizePasscode(value = '') {
  const text = String(value || '').trim();
  const match = text.match(/(?:pwd|passcode|password|提取码|访问码|密码)\s*[=:：]?\s*([0-9A-Za-z]{3,12})/i);
  return (match?.[1] || text).replace(/[^0-9A-Za-z]/g, '').slice(0, 12);
}

export function parseQuarkShare(input = '') {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/\//, '')}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (!/(^|\.)pan\.quark\.cn$/i.test(url.hostname)) return null;
  const match = url.pathname.match(/^\/s\/([0-9A-Za-z]+)/);
  if (!match) return null;
  const pwdId = match[1];
  const passcode =
    normalizePasscode(url.searchParams.get('pwd') || url.searchParams.get('passcode') || '') || '';
  const canonical = `https://pan.quark.cn/s/${pwdId}`;
  return { pwdId, passcode, url: canonical };
}

export function extractQuarkLinks(text = '') {
  const source = String(text || '').replace(/\\\//g, '/');
  const found = new Map();
  for (const regex of [QUARK_SHARE_RE, BARE_QUARK_RE]) {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(source))) {
      const pwdId = match[1];
      if (!found.has(pwdId)) {
        let passcode = '';
        const queryIndex = match[0].indexOf('?');
        if (queryIndex >= 0) {
          const params = new URLSearchParams(match[0].slice(queryIndex + 1).replace(/&amp;/g, '&'));
          passcode = normalizePasscode(params.get('pwd') || params.get('passcode') || '');
        }
        found.set(pwdId, {
          pwdId,
          passcode,
          url: `https://pan.quark.cn/s/${pwdId}`,
        });
      }
    }
  }
  return [...found.values()];
}

export function withPasscode(url, passcode) {
  const share = parseQuarkShare(url);
  if (!share) return url;
  const code = normalizePasscode(passcode);
  return code ? `${share.url}?pwd=${encodeURIComponent(code)}` : share.url;
}

export function normalizeDate(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' || /^\d{10,16}$/.test(String(value))) {
    let number = Number(value);
    if (number > 1e15) number = Math.floor(number / 1000);
    if (number > 1e12) number = Math.floor(number / 1000);
    if (number > 1e9) {
      const date = new Date(number * 1000);
      return Number.isNaN(date.getTime()) ? '' : date.toISOString();
    }
  }
  const text = String(value).trim();
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  const match = text.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
  }
  return '';
}

export function formatBytes(bytes) {
  const number = Number(bytes);
  if (!Number.isFinite(number) || number <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let index = 0;
  let value = number;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(value >= 10 ? 1 : 2)} ${units[index]}`;
}

export function sanitizeFolderName(value = '') {
  let name = String(value || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!name) name = '未命名资源';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name = `_${name}`;
  return name.slice(0, 60).trim() || '未命名资源';
}

export function safeError(error, fallback = '请求失败') {
  const message = error?.message || fallback;
  return String(message)
    .replace(/cookie[^,;]*/gi, 'cookie')
    .replace(/__pus=[^;,\s]+/gi, '__pus=***')
    .replace(/__puus=[^;,\s]+/gi, '__puus=***')
    .slice(0, 180);
}

export function hashId(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 12);
}

export async function mapLimit(items, limit, mapper) {
  const list = [...items];
  const results = new Array(list.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, list.length)) }, async () => {
    while (cursor < list.length) {
      const index = cursor++;
      try {
        results[index] = await mapper(list[index], index);
      } catch (error) {
        results[index] = { error };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

export function uniqueBy(items, keyFn) {
  const seen = new Set();
  const output = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}
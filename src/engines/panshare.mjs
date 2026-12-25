import {
  cleanTitle,
  fetchJson,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
} from '../util.mjs';

const MIRRORS = [
  {
    resources: 'https://cdn.jsdelivr.net/gh/latalata/panshare-lite@main/resources.json',
    index: 'https://cdn.jsdelivr.net/gh/latalata/panshare-lite@main/assets/search-index.json',
  },
  { resources: 'https://panshare.cc.cd/resources.json', index: 'https://panshare.cc.cd/assets/search-index.json' },
];
const SITE_URL = 'https://panshare.cc.cd/';
const CACHE_TTL = 6 * 60 * 60 * 1000;

let cache = null;
let inflight = null;

export function clearPanshareCache() {
  cache = null;
  inflight = null;
}

export async function warmupPanshare() {
  try {
    await loadLibrary(14_000);
  } catch {
    // 预加载失败时留给实际搜索重试。
  }
}

function compact(value = '') {
  return String(value)
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[·・:：\-_/\\()（）[\]【】《》「」『』,，.。!！?？|+&]/g, '');
}

function relevance(text, needle) {
  const normalized = compact(text);
  if (!normalized) return Number.POSITIVE_INFINITY;
  if (normalized === needle) return 0;
  if (normalized.startsWith(needle)) return 1 + Math.min(500, normalized.length - needle.length);
  if (normalized.includes(needle)) return 501 + Math.min(2000, normalized.length - needle.length);
  return Number.POSITIVE_INFINITY;
}

function bytesFromGB(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number * 1024 * 1024 * 1024) : 0;
}

async function loadLibrary(timeout) {
  if (cache && Date.now() - cache.at < CACHE_TTL) return cache;
  if (inflight) return inflight;
  inflight = (async () => {
    const fetchWithMirror = (key, timeoutMs) => {
      const [primary, fallback] = MIRRORS;
      return fetchJson(primary[key], {
        timeout: timeoutMs,
        headers: { referer: SITE_URL },
      }).catch(() => fetchJson(fallback[key], {
        timeout: timeoutMs,
        headers: { referer: SITE_URL },
      }));
    };
    const resourcesPromise = fetchWithMirror('resources', Math.min(timeout, 10_000));
    // 游戏名索引约 1 MB，偶尔会比 resources.json 慢或失败。
    const indexPromise = fetchWithMirror('index', Math.max(6_000, Math.min(timeout, 14_000)))
      .catch(() => null);
    const [resources, index] = await Promise.all([resourcesPromise, indexPromise]);
    if (!resources || !Array.isArray(resources.items)) {
      throw new Error('PanShare 资源库返回格式异常');
    }
    const items = new Map();
    for (const item of resources.items) {
      const no = Number(item?.no);
      if (Number.isFinite(no) && item?.link) items.set(no, item);
    }
    const games = Array.isArray(index?.items)
      ? index.items
        .filter((entry) => Array.isArray(entry) && entry.length >= 2)
        .map(([name, no]) => ({ name: cleanTitle(name || ''), no: Number(no) }))
        .filter((entry) => entry.name && Number.isFinite(entry.no))
      : [];
    cache = {
      at: Date.now(),
      resources,
      items,
      games,
      updated: normalizeDate(resources.updated || index?.updated || ''),
    };
    return cache;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

export async function searchPanshare({ q, timeout = 12_000 }) {
  const needle = compact(q);
  if (!needle) return { results: [], meta: { engine: 'panshare', note: '复古游戏资源库' } };
  const library = await loadLibrary(Math.min(timeout, 14_000));
  const rows = [];
  const seen = new Set();

  const add = (title, item, description) => {
    const share = parseQuarkShare(item.link || '');
    if (!share || seen.has(share.pwdId)) return;
    const cleanName = cleanTitle(title || item.name || '');
    if (!cleanName) return;
    seen.add(share.pwdId);
    rows.push({
      title: cleanName,
      url: share.url,
      passcode: normalizePasscode(share.passcode || ''),
      source: 'panshare',
      datetime: library.updated,
      size: bytesFromGB(item.sizeGB),
      description,
      detail: SITE_URL,
    });
  };

  for (const item of library.items.values()) {
    if (!compact(item.name).includes(needle)) continue;
    add(
      item.name,
      item,
      `${item.cat || '复古游戏'} · ${item.size || ''} · ${Number(item.fileNum || 0)} 个文件 · PanShare 复古游戏库`,
    );
  }

  const gameMatches = library.games
    .filter((entry) => compact(entry.name).includes(needle))
    .sort((a, b) => relevance(a.name, needle) - relevance(b.name, needle)
      || a.name.length - b.name.length);
  for (const entry of gameMatches.slice(0, 240)) {
    const item = library.items.get(entry.no);
    if (!item) continue;
    add(
      entry.name,
      item,
      `收录于「${item.name}」 · ${item.size || ''} · ${Number(item.fileNum || 0)} 个文件 · PanShare 复古游戏库`,
    );
    if (rows.length >= 80) break;
  }

  return {
    results: rows.slice(0, 80),
    meta: {
      engine: 'panshare',
      note: `复古游戏库 · ${library.items.size} 个资源包 / ${library.games.length} 个游戏名`,
    },
  };
}

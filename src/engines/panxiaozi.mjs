import {
  cleanTitle,
  extractQuarkLinks,
  fetchText,
  getLdJsonBlocks,
  mapLimit,
  normalizeDate,
  parseQuarkShare,
  sleep,
  uniqueBy,
} from '../util.mjs';

function parseList(html) {
  const items = [];
  for (const block of getLdJsonBlocks(html)) {
    if (block?.['@type'] !== 'ItemList') continue;
    for (const element of block.itemListElement || []) {
      const url = String(element.url || '');
      if (!/\/resource\/\d+/.test(url)) continue;
      items.push({
        name: cleanTitle(element.name || ''),
        url: url.startsWith('http') ? url : `https://pan.xiaozi.cc${url}`,
      });
    }
  }
  if (!items.length) {
    const regex = /https?:\/\/pan\.xiaozi\.cc\/resource\/\d+/g;
    for (const match of html.matchAll(regex)) {
      items.push({ name: '', url: match[0] });
    }
  }
  return uniqueBy(items, (item) => item.url).slice(0, 6);
}

function detailMeta(html) {
  let description = '';
  let date = '';
  let genre = '';
  for (const block of getLdJsonBlocks(html)) {
    if (block?.['@type'] === 'CreativeWork') {
      description = cleanTitle(block.description || '');
      date = normalizeDate(block.dateModified || block.datePublished || '');
      genre = cleanTitle(block.genre || '');
      break;
    }
  }
  return { description, date, genre };
}

export async function searchPanxiaozi({ q, timeout = 15_000, limit = 4 }) {
  const params = new URLSearchParams({ q });
  let html = '';
  let items = [];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    html = await fetchText(`https://pan.xiaozi.cc/resource?${params.toString()}`, {
      timeout,
      headers: { referer: 'https://pan.xiaozi.cc/' },
    });
    items = parseList(html);
    if (items.length) break;
    if (attempt === 0) await sleep(300);
  }
  if (!items.length) {
    return { results: [], meta: { engine: 'panxiaozi', note: '没有匹配条目' } };
  }

  const details = await mapLimit(items.slice(0, Math.max(1, Math.min(6, limit))), 4, async (item) => {
    const page = await fetchText(item.url, {
      timeout: Math.min(6_000, timeout),
      headers: { referer: 'https://pan.xiaozi.cc/resource' },
    });
    const meta = detailMeta(page);
    const links = extractQuarkLinks(page);
    return links.map((link) => ({
      title: cleanTitle([item.name, meta.genre ? `［${meta.genre}］` : ''].join('') || `资源 ${link.pwdId}`),
      description: meta.description,
      url: link.url,
      passcode: link.passcode,
      source: 'panxiaozi',
      datetime: meta.date,
      detail: item.url,
    }));
  });

  const rows = [];
  let failed = 0;
  for (const detail of details) {
    if (detail?.error) {
      failed += 1;
      continue;
    }
    rows.push(...detail);
  }
  if (!rows.length && failed === details.length) {
    throw new Error('盘小子详情页抓取失败');
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 12),
    meta: {
      engine: 'panxiaozi',
      note: failed ? `${failed} 个详情页失败` : '搜索页 + 详情页直链',
    },
  };
}
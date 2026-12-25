import {
  cleanTitle,
  extractQuarkLinks,
  fetchText,
  mapLimit,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  stripTags,
  uniqueBy,
} from '../util.mjs';

const BASE = 'http://kkv.q-23.cn';

function parseSearch(html) {
  const items = [];
  const regex = /<h2[^>]*class="[^"]*entry-title[^"]*"[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = regex.exec(html))) {
    const title = cleanTitle(match[2] || '');
    if (!title) continue;
    const url = match[1].replace(/&amp;/g, '&');
    if (!url) continue;
    items.push({ title, url });
  }
  return items;
}

function detailMeta(html) {
  const title = cleanTitle(
    html.match(/<h1[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '',
  );
  const description = stripTags(
    html.match(/<div[^>]*class="[^"]*entry-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '',
  ).slice(0, 240);
  const dateText =
    html.match(/<time[^>]*class="[^"]*updated[^"]*"[^>]*datetime="([^"]+)"/i)?.[1] ||
    html.match(/<time[^>]*datetime="([^"]+)"/i)?.[1] ||
    '';
  return { title, description, date: normalizeDate(dateText) };
}

export async function searchKkv({ q, timeout = 12_000 }) {
  const searchHtml = await fetchText(`${BASE}/?s=${encodeURIComponent(q)}`, {
    timeout: 8_000,
    headers: {
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      referer: `${BASE}/`,
    },
  });
  const needle = String(q).replace(/\s+/g, '').toLowerCase();
  const items = parseSearch(searchHtml)
    .filter((item) => item.title.replace(/\s+/g, '').toLowerCase().includes(needle))
    .slice(0, 10);
  if (!items.length) {
    return { results: [], meta: { engine: 'kkv', note: '没有标题匹配条目' } };
  }

  const details = await mapLimit(items, 4, async (item) => {
    const html = await fetchText(item.url, {
      timeout: Math.min(7_000, timeout),
      headers: { referer: `${BASE}/` },
    });
    const meta = detailMeta(html);
    const title = meta.title || item.title;
    const links = extractQuarkLinks(html);
    return links.map((link) => ({
      title,
      description: meta.description,
      url: link.url,
      passcode: normalizePasscode(link.passcode || ''),
      source: 'kkv',
      datetime: meta.date,
      detail: item.url,
    }));
  });

  const rows = [];
  for (const detail of details) {
    if (!detail?.error) rows.push(...detail);
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 30),
    meta: {
      engine: 'kkv',
      note: rows.length ? '搜索页 + 详情页直链' : '详情页没有夸克直链',
    },
  };
}
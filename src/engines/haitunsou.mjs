import {
  cleanTitle,
  fetchText,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  uniqueBy,
} from '../util.mjs';

function parseEmbeddedList(html) {
  const patterns = [
    /const\s+list\s*=\s*JSON\.parse\('([\s\S]*?)'\);/,
    /let\s+listItems\s*=\s*JSON\.parse\('([\s\S]*?)'\);/,
  ];
  for (const pattern of patterns) {
    const match = String(html).match(pattern);
    if (!match) continue;
    try {
      const parsed = JSON.parse(match[1]);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // 页面结构变化时尝试下一个标记。
    }
  }
  return [];
}

export async function searchHaitunsou({ q, timeout = 10_000 }) {
  const url = `https://www.haitunsou.com/s/${encodeURIComponent(q)}.html`;
  const html = await fetchText(url, {
    timeout,
    headers: {
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      referer: 'https://www.haitunsou.com/',
    },
  });
  const rows = parseEmbeddedList(html).map((item) => {
    const share = parseQuarkShare(item?.url || '');
    if (!share) return null;
    const title = cleanTitle(item.title || item.name || '');
    if (!title) return null;
    return {
      title,
      url: share.url,
      passcode: normalizePasscode(item.code || share.passcode || ''),
      source: 'haitunsou',
      datetime: normalizeDate(item.times || ''),
      size: 0,
    };
  }).filter(Boolean);
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 60),
    meta: {
      engine: 'haitunsou',
      note: '站点直带 JSON 索引',
    },
  };
}
import {
  cleanTitle,
  extractQuarkLinks,
  fetchJson,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  stripTags,
  uniqueBy,
} from '../util.mjs';

const API = 'https://amuyouxi.cn/wp-json/wp/v2/posts';

function mapPost(post) {
  const title = cleanTitle(post?.title?.rendered || '');
  if (!title) return [];
  const content = String(post?.content?.rendered || '');
  const description = stripTags(content).slice(0, 240);
  return extractQuarkLinks(content).map((link) => ({
    title,
    url: link.url,
    passcode: normalizePasscode(link.passcode || ''),
    source: 'amu',
    datetime: normalizeDate(post.modified || post.date || ''),
    size: 0,
    description,
    detail: post.link || '',
  }));
}

export async function searchAmu({ q, timeout = 10_000 }) {
  const params = new URLSearchParams({
    search: q,
    per_page: '20',
    _fields: 'id,title,link,content,date,modified',
  });
  const payload = await fetchJson(`${API}?${params.toString()}`, {
    timeout,
    headers: {
      accept: 'application/json',
      referer: 'https://amuyouxi.cn/',
    },
  });
  if (!Array.isArray(payload)) {
    throw new Error(payload?.message || '阿木资源返回格式异常');
  }
  const rows = payload.flatMap(mapPost);
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 60),
    meta: {
      engine: 'amu',
      note: '游戏资源 · WordPress 站内搜索',
    },
  };
}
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

const BASES = ['https://bbs.dyyjv.com', 'https://bbs.dyyjmax.org'];
const MAX_RESULTS = 50;

function parsePayload(payload) {
  const discussions = Array.isArray(payload?.data) ? payload.data : [];
  const posts = new Map();
  for (const item of Array.isArray(payload?.included) ? payload.included : []) {
    if (item?.type === 'posts' && item.id) posts.set(String(item.id), item);
  }
  const rows = [];
  for (const discussion of discussions) {
    const title = cleanTitle(discussion?.attributes?.title || '');
    if (!title) continue;
    const postId = String(
      discussion?.relationships?.mostRelevantPost?.data?.id ||
      discussion?.relationships?.firstPost?.data?.id ||
      '',
    );
    const post = posts.get(postId);
    if (!post) continue;
    const contentHtml = String(post?.attributes?.contentHtml || '');
    const links = extractQuarkLinks(contentHtml);
    if (!links.length) continue;
    const description = stripTags(contentHtml).slice(0, 260);
    const datetime = normalizeDate(
      post?.attributes?.createdAt || discussion?.attributes?.createdAt || '',
    );
    for (const link of links) {
      rows.push({
        title,
        url: link.url,
        passcode: normalizePasscode(link.passcode || ''),
        source: 'dyyj',
        datetime,
        description,
        detail: discussion?.links?.self ? `https://bbs.dyyjv.com${discussion.links.self}` : '',
      });
    }
  }
  return rows;
}

export async function searchDyyj({ q, timeout = 10_000 }) {
  const settled = await Promise.allSettled(
    BASES.map(async (base) => {
      const params = new URLSearchParams({
        'filter[q]': q,
        include: 'mostRelevantPost',
        'page[limit]': String(MAX_RESULTS),
      });
      return fetchJson(`${base}/api/discussions?${params.toString()}`, {
        timeout: Math.min(timeout, 8_000),
        headers: {
          accept: 'application/json',
          referer: `${base}/`,
        },
      });
    }),
  );
  const rows = [];
  const errors = [];
  for (const item of settled) {
    if (item.status === 'fulfilled') rows.push(...parsePayload(item.value));
    else errors.push(item.reason?.message || '请求失败');
  }
  if (!rows.length && errors.length) {
    throw new Error(`电影云集暂时不可用（${errors[0]}）`);
  }
  const unique = uniqueBy(rows, (row) => parseQuarkShare(row.url)?.pwdId);
  return {
    results: unique.slice(0, 80),
    meta: {
      engine: 'dyyj',
      note: '论坛帖子 · Flarum API',
    },
  };
}
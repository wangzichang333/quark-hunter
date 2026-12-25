import {
  cleanTitle,
  hashId,
  normalizePasscode,
  parseQuarkShare,
} from './util.mjs';

const NOISE_WORDS = [
  '4k', '8k', '2160p', '1080p', '720p', 'uhd', 'fhd', 'hd', 'hdr10', 'hdr',
  'remux', 'bluray', 'blu-ray', 'web-dl', 'webrip', 'bdrip', 'hevc', 'h265', 'h264', 'x265', 'x264',
  '蓝光', '原盘', '高清', '超清', '高码', '高码率', '60帧', '120帧', '杜比', '视界', '全景声',
  '国粤双语', '国语', '粤语', '中字', '双语', '内封', '内嵌', '字幕', '完整版', '未删减',
  '珍藏版', '收藏版', '修复版', '精校版', '合集', '全集', '全一季', '更新至', '连载',
  '电影', '电视剧', '动漫', '纪录片', '综艺', '剧集', '美剧', '韩剧', '日剧', '国剧',
  '夸克网盘', '夸克', '百度网盘', '阿里云盘', '迅雷网盘', '网盘', '资源', '分享', '链接',
  '下载', '在线', '观看', '免费', '无删减', '纯净版', '收藏', '持续更新',
];

const SPAM_WORDS = ['扫码', '公众号', '加微信', '防失联', '全网资源', '小程序', '点击领取', '免费领取', '最新地址', '发布页'];
const QUALITY_WORDS = ['4k', '2160p', '1080p', '720p', '8k', 'remux', '蓝光', '原盘', 'hdr', '杜比视界', '高码'];

const SOURCE_META = {
  melost: { label: '影盘社', rank: 1.03 },
  meitizy: { label: 'Meitizy', rank: 1.03 },
  yunso: { label: '小云', rank: 1 },
  ikantv: { label: '爱看', rank: 1.01 },
  haitunsou: { label: '海豚', rank: 1 },
  kkv: { label: '小悠家', rank: 1 },
  quarkres: { label: '热门夸克', rank: 1.02 },
  amu: { label: '阿木', rank: 1.02 },
  panshare: { label: 'PanShare', rank: 1.03 },
  panxiaozi: { label: '盘小子', rank: 1.05 },
  pansou: { label: '盘搜', rank: 1 },
  qlf: { label: 'QLF镜像', rank: 1 },
  xbkjz: { label: '小宝', rank: 1 },
  gugeso: { label: '谷哥搜', rank: 1 },
  haisou: { label: '海搜', rank: 0.98 },
  bing: { label: '网页索引', rank: 0.9 },
  custom: { label: '自定义', rank: 0.95 },
};

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function displayTitle(value = '') {
  const original = cleanTitle(value);
  return original
    .replace(/^\d{3,}\s*[_-]\s*(?:[A-Z]\s+)?/i, '')
    .replace(/^[A-Z]\s+(?=[\u3400-\u9fff])/, '')
    .replace(/^\d{4}\.\s*/, '')
    .trim() || original;
}

function chineseNumber(value = '') {
  const text = String(value);
  if (/^\d+$/.test(text)) return Number(text);
  if (text === '十') return 10;
  let total = 0;
  let current = 0;
  for (const char of text) {
    if (char === '十' || char === '百') {
      const unit = char === '十' ? 10 : 100;
      total += (current || 1) * unit;
      current = 0;
    } else if (char in CN_DIGITS) {
      current = CN_DIGITS[char];
    }
  }
  return total + current;
}

export function normalizeNumbers(value = '') {
  return String(value)
    .replace(/第\s*([零〇一二两三四五六七八九十百\d]+)\s*([季部集期])/g, (_, number, unit) => (
      `第${chineseNumber(number)}${unit}`
    ))
    .replace(/([零〇一二两三四五六七八九十百]+)\s*季/g, (_, number) => `${chineseNumber(number)}季`);
}

export function normalizeText(value = '') {
  return normalizeNumbers(String(value).normalize('NFKC').toLowerCase())
    .replace(/[【】[\]（）()《》<>「」『』]/g, ' ')
    .replace(/[+&/\\|,，。.、:：;；!！?？'"“”‘’·—_~`@#$%^*={}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const NOISE_RE = new RegExp(
  `(?:${NOISE_WORDS.map(escapeRegex).sort((a, b) => b.length - a.length).join('|')})`,
  'gi',
);

export function coreText(value = '') {
  return normalizeText(value)
    .replace(/\.(?:mp4|mkv|avi|mov|ts|flv|rmvb|wmv|txt|epub|mobi|pdf|azw3|zip|rar|7z)\b/gi, ' ')
    .replace(NOISE_RE, ' ')
    .replace(/\b(?:s\d{1,2}|season\s*\d{1,2})\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCjk(char = '') {
  return /[\u3400-\u9fff]/.test(char);
}

export function tokenize(value = '') {
  const text = coreText(value);
  const tokens = new Set();
  for (const word of text.match(/[a-z]+/g) || []) {
    if (word.length > 1) tokens.add(word);
  }
  for (const run of text.match(/[\u3400-\u9fff]+[0-9]*|[0-9]+[\u3400-\u9fff]+|[\u3400-\u9fff]+/g) || []) {
    if (run.length === 1) tokens.add(run);
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.add(run.slice(index, index + 2));
    }
    if (run.length <= 6) tokens.add(run);
  }
  for (const season of text.match(/第\s*\d+\s*[季部集期]|全\s*\d+\s*季|s\d{1,2}/gi) || []) {
    tokens.add(season.replace(/\s+/g, '').toLowerCase());
  }
  for (const number of text.match(/\d+/g) || []) {
    if (number.length <= 2) tokens.add(number);
  }
  return [...tokens];
}

function containsToken(haystack, token) {
  if (!token) return false;
  if (/^[a-z0-9]+$/.test(token)) {
    return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(token)}(?:[^a-z0-9]|$)`, 'i').test(haystack);
  }
  return haystack.includes(token);
}

function diceCoefficient(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap += 1;
  return (2 * overlap) / (a.size + b.size);
}

function levenshtein(left = '', right = '') {
  const a = [...left];
  const b = [...right];
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

function sequenceRatio(left, right) {
  if (!left && !right) return 0;
  const distance = levenshtein(left, right);
  return 1 - distance / Math.max(left.length, right.length, 1);
}

function extractYear(value = '') {
  const match = String(value).match(/(?:19|20)\d{2}/);
  return match ? Number(match[0]) : 0;
}

function extractSeason(value = '', { allowTrailing = false } = {}) {
  const text = normalizeNumbers(value);
  const patterns = [
    /第\s*(\d{1,2})\s*[季部]/i,
    /(?:^|[^a-z])s(\d{1,2})(?:[^0-9]|$)/i,
    /season\s*(\d{1,2})/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return Number(match[1]);
  }
  const total = text.match(/全\s*(\d{1,2})\s*季/);
  if (total) return { total: Number(total[1]) };
  if (!allowTrailing) return 0;
  const trailing = text.match(/(?:^|\s)[\u3400-\u9fff]{2,}\s*(\d{1,2})(?=\s|$)/)
    || text.match(/^[\u3400-\u9fff]{2,}(\d{1,2})(?=\s|$)/);
  if (trailing) return Number(trailing[1]);
  return 0;
}

function stripSeason(value = '', { allowTrailing = false } = {}) {
  let text = normalizeNumbers(value);
  text = text
    .replace(/第\s*\d{1,2}\s*[季部集期]/g, ' ')
    .replace(/(?:^|\s)s\d{1,2}(?=\s|$)/gi, ' ')
    .replace(/season\s*\d{1,2}/gi, ' ')
    .replace(/全\s*\d{1,2}\s*季/g, ' ');
  if (allowTrailing) {
    text = text.replace(/(^|\s)([\u3400-\u9fff]{2,})\s*(\d{1,2})(?=\s|$)/, '$1$2');
    text = text.replace(/^([\u3400-\u9fff]{2,})(\d{1,2})(?=\s|$)/, '$1');
  }
  return text.replace(/\s+/g, ' ').trim();
}

function qualityTags(value = '') {
  const text = String(value).toLowerCase();
  return QUALITY_WORDS.filter((word) => text.includes(word));
}

function freshnessScore(date = '') {
  if (!date) return 0;
  const time = new Date(date).getTime();
  if (!Number.isFinite(time)) return 0;
  const days = (Date.now() - time) / 86_400_000;
  if (days < 0) return 1;
  if (days <= 30) return 2;
  if (days <= 180) return 1;
  return 0;
}

function sourceMeta(source = '') {
  const key = String(source).split(':')[0].toLowerCase();
  return SOURCE_META[key] || { label: key || '未知', rank: 0.85 };
}

export function sourceLabel(source = '') {
  const [key, ...rest] = String(source).split(':');
  const meta = SOURCE_META[key] || { label: key || '未知' };
  const detail = rest.join(':');
  if (['pansou', 'qlf', 'xbkjz'].includes(key) && detail) {
    if (detail.startsWith('tg:')) return `TG · ${detail.slice(3)}`;
    if (detail.startsWith('plugin:')) return `插件 · ${detail.slice(7)}`;
    return `盘搜 · ${detail}`;
  }
  return detail ? `${meta.label} · ${detail}` : meta.label;
}

export function scoreResult(query, result) {
  const queryText = normalizeText(query);
  const queryCore = coreText(query) || queryText;
  const title = displayTitle(result.title || '');
  const titleCore = coreText(title);
  const verifiedTitle = cleanTitle(result.verifiedTitle || '');
  const context = [
    ...(Array.isArray(result.files) ? result.files.map((file) => file.name || '') : []),
    result.firstFileName || '',
  ].join(' ');

  const querySeason = extractSeason(query);
  const titleSeason = extractSeason(title, { allowTrailing: Boolean(querySeason) });
  const queryMatchText = stripSeason(queryCore) || queryCore;
  const titleMatchText = stripSeason(titleCore, { allowTrailing: Boolean(querySeason) }) || titleCore;
  const haystack = `${titleMatchText} ${coreText(stripSeason(verifiedTitle, { allowTrailing: Boolean(querySeason) }))} ${coreText(stripSeason(context, { allowTrailing: Boolean(querySeason) }))}`.trim();

  const queryTokens = tokenize(queryMatchText);
  const titleTokens = tokenize(`${stripSeason(title, { allowTrailing: Boolean(querySeason) })} ${stripSeason(verifiedTitle, { allowTrailing: Boolean(querySeason) })}`);

  const hitCount = queryTokens.filter((token) => containsToken(haystack, token)).length;
  const coverage = queryTokens.length ? hitCount / queryTokens.length : 0;
  const dice = diceCoefficient(queryTokens, titleTokens);
  const sequence = sequenceRatio(queryMatchText, titleMatchText);
  let score = 100 * (0.55 * coverage + 0.3 * dice + 0.15 * Math.max(0, sequence));

  const reasons = [];
  if (queryMatchText.length >= 2 && titleMatchText.includes(queryMatchText)) {
    score += 12;
    reasons.push('标题精确命中');
  } else if (queryMatchText.length >= 2 && titleMatchText.startsWith(queryMatchText.slice(0, Math.max(2, Math.floor(queryMatchText.length * 0.7))))) {
    score += 3;
  }
  if (coverage >= 0.999) reasons.push('关键词全覆盖');
  else if (coverage >= 0.6) reasons.push(`关键词覆盖 ${Math.round(coverage * 100)}%`);

  const queryYear = extractYear(query);
  const titleYear = extractYear(title);
  if (queryYear && titleYear) {
    if (queryYear === titleYear) {
      score += 4;
      reasons.push(`${queryYear} 年份一致`);
    } else {
      score -= 5;
    }
  }

  if (querySeason && typeof querySeason === 'number') {
    if (typeof titleSeason === 'number' && titleSeason === querySeason) {
      score += 10;
      reasons.push(`第 ${querySeason} 部/季一致`);
    } else if (titleSeason && typeof titleSeason === 'object' && titleSeason.total >= querySeason) {
      score += 5;
      reasons.push(`合集包含第 ${querySeason} 季`);
    } else if (typeof titleSeason === 'number' && titleSeason !== querySeason) {
      score -= 15;
    }
  }

  const tags = qualityTags(title);
  if (tags.length) {
    score += Math.min(2, 0.8 + tags.length * 0.3);
    if (tags.some((tag) => ['4k', '2160p', 'remux', '蓝光', '原盘'].includes(tag))) {
      reasons.push('4K / 原盘');
    }
  }

  if (result.verified?.ok) {
    score += 3;
    reasons.push('链接有效');
  }
  if (result.verified && result.verified.ok === false && result.verified.state !== 'error') {
    score -= 100;
    reasons.length = 0;
    reasons.push(result.verified.state === 'locked' ? '需要提取码' : '链接已失效');
  }

  score += Math.min(1.5, sourceMeta(result.source).rank);
  score += freshnessScore(result.datetime);

  if (SPAM_WORDS.some((word) => title.includes(word))) score -= 18;

  if (coverage < 0.25) score = Math.min(score, 38);
  if (dice < 0.08 && sequence < 0.28) score = Math.min(score, 25);
  if (!title) score = 1;

  score = Math.max(1, Math.min(99, Math.round(score)));
  return { score, coverage, dice, reasons };
}

function titleKey(result) {
  const base = coreText(result.verifiedTitle || result.title || '');
  if (!base) return '';
  return base
    .replace(/[^\p{Script=Han}a-z0-9]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mergeSources(left = [], right = []) {
  const map = new Map();
  for (const item of [...left, ...right]) {
    const key = item.source || item.label;
    if (!key) continue;
    const existing = map.get(key);
    if (existing) {
      existing.count = (existing.count || 1) + 1;
    } else {
      map.set(key, { ...item, count: 1 });
    }
  }
  return [...map.values()];
}

function normalizeResult(raw = {}) {
  const share = parseQuarkShare(raw.url || '');
  if (!share) return null;
  const title = displayTitle(raw.title || raw.note || '');
  if (!title) return null;
  const source = String(raw.source || 'unknown');
  const verified = raw.verified && typeof raw.verified === 'object' ? raw.verified : null;
  return {
    id: share.pwdId,
    pwdId: share.pwdId,
    title,
    url: share.url,
    passcode: normalizePasscode(raw.passcode || share.passcode || ''),
    source,
    sources: [{ source, label: sourceLabel(source) }],
    datetime: raw.datetime || '',
    size: Number(raw.size || 0),
    firstFileName: raw.firstFileName || verified?.firstFileName || '',
    files: Array.isArray(raw.files) ? raw.files.slice(0, 8) : [],
    verified,
    verifiedTitle: verified?.title || '',
    description: String(raw.description || '').slice(0, 300),
  };
}

export function rankResults(rawResults = [], query = '', { limit = 240 } = {}) {
  const normalized = [];
  for (const item of rawResults) {
    const result = normalizeResult(item);
    if (result) normalized.push(result);
  }

  const merged = new Map();
  for (const item of normalized) {
    const existing = merged.get(item.pwdId);
    if (!existing) {
      merged.set(item.pwdId, item);
      continue;
    }
    existing.sources = mergeSources(existing.sources, item.sources);
    if (item.title.length > existing.title.length && !existing.verified) existing.title = item.title;
    if (!existing.passcode && item.passcode) existing.passcode = item.passcode;
    if (!existing.datetime && item.datetime) existing.datetime = item.datetime;
    if (!existing.size && item.size) existing.size = item.size;
    if (!existing.verified && item.verified) {
      existing.verified = item.verified;
      existing.verifiedTitle = item.verifiedTitle;
    }
  }

  const scored = [...merged.values()].map((item) => {
    const scoredResult = scoreResult(query, item);
    return {
      ...item,
      score: scoredResult.score,
      reasons: scoredResult.reasons,
      dead: Boolean(item.verified && item.verified.ok === false && item.verified.state !== 'error'),
    };
  });

  scored.sort((left, right) => {
    if (left.dead !== right.dead) return left.dead ? 1 : -1;
    if (right.score !== left.score) return right.score - left.score;
    const leftVerified = left.verified?.ok ? 1 : 0;
    const rightVerified = right.verified?.ok ? 1 : 0;
    if (rightVerified !== leftVerified) return rightVerified - leftVerified;
    return (right.datetime || '').localeCompare(left.datetime || '');
  });

  const groups = new Map();
  for (const item of scored) {
    const key = `${titleKey(item) || item.pwdId}|${item.dead ? 'dead' : 'live'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const output = [];
  const consumed = new Set();
  for (const item of scored) {
    if (consumed.has(item.pwdId)) continue;
    const key = `${titleKey(item) || item.pwdId}|${item.dead ? 'dead' : 'live'}`;
    const group = (groups.get(key) || []).filter((entry) => !consumed.has(entry.pwdId));
    const copies = group.slice(1, 6).map((entry) => ({
      id: entry.id,
      url: entry.url,
      passcode: entry.passcode,
      source: entry.source,
      sources: entry.sources,
      score: entry.score,
      datetime: entry.datetime,
    }));
    for (const entry of group) consumed.add(entry.pwdId);
    output.push({ ...item, copies, copyCount: copies.length });
  }

  const results = output.slice(0, Math.max(1, Math.min(200, Number(limit) || 80))).map((item, index) => ({
    ...item,
    rank: index + 1,
    sourceLabels: item.sources.map((source) => sourceLabel(source.source)),
  }));

  return {
    results,
    best: results[0] || null,
    stats: {
      raw: rawResults.length,
      unique: merged.size,
      returned: results.length,
      dead: results.filter((item) => item.dead).length,
    },
  };
}

export function resultIdentity(result = {}) {
  return result.pwdId || hashId(result.url || '');
}
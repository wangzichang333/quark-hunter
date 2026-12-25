const MODIFIER_RE = /(电视剧|电影|动漫|纪录片|综艺|4K|2160P|1080P|720P|高清|超清|全集|合集|完整版|在线观看|下载|夸克|网盘)/gi;

export function compactCjk(value = '') {
  return String(value)
    .replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildQueryVariants(value = '') {
  const original = String(value || '').trim();
  if (!original) return [];
  const compact = compactCjk(original);
  const variants = [compact];
  if (!/[\u3400-\u9fff]/.test(original)) return variants;

  const withoutModifiers = compact
    .replace(MODIFIER_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutModifiers && withoutModifiers !== compact) variants.push(withoutModifiers);

  const noSpaces = compact.replace(/\s+/g, '');
  if (!/\d/.test(compact) && noSpaces && noSpaces !== compact && noSpaces !== withoutModifiers) variants.push(noSpaces);

  return [...new Set(variants)].slice(0, 3);
}
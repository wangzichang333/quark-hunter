const $ = (id) => document.getElementById(id);
const state = {
  config: null,
  engines: [],
  query: '',
  raw: [],
  ranked: [],
  best: null,
  saved: new Set(),
  searchId: 0,
  rankTimer: null,
  busy: false,
  sourceDone: 0,
  sourceTotal: 0,
  sourceErrors: 0,
};

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(message, type = '') {
  const region = $('miniToast');
  if (!region) return;
  const node = document.createElement('div');
  node.className = `mini-toast ${type}`.trim();
  node.textContent = message;
  region.appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    setTimeout(() => node.remove(), 180);
  }, 2400);
}

function formatSize(bytes) {
  const number = Number(bytes);
  if (!Number.isFinite(number) || number <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = number;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(value >= 10 ? 1 : 2)} ${units[index]}`;
}

function formatDate(value = '') {
  if (!value) return '';
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return '';
  const days = Math.floor((Date.now() - time) / 86_400_000);
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  if (days < 30) return `${days} 天前`;
  return new Date(time).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

function pwdIdFromUrl(value = '') {
  return String(value).match(/pan\.quark\.cn\/s\/([0-9A-Za-z]+)/i)?.[1] || '';
}

function cleanKeyword(input = '') {
  const original = String(input || '').trim();
  if (!original) return '';
  let text = original
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/pan\.quark\.cn\/s\/[0-9A-Za-z]+/gi, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[《》【】\[\]（）()「」『』]/g, ' ')
    .replace(/(?:4K|8K|2160P|1080P|720P|高清|超清|蓝光|原盘|REMUX|HDR|杜比视界|中字|双语|国语|粤语|内封|内嵌|字幕)/gi, ' ')
    .replace(/(?:夸克网盘|夸克|网盘资源|资源分享|免费下载|在线观看|完整版|未删减|全集|合集)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-_·|,，。.、:：;；]+|[\s\-_·|,，。.、:：;；]+$/g, '')
    .trim();
  if (!text) text = original;
  return text.slice(0, 80).trim();
}

function api(path, { method = 'GET', body, timeout = 60_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const options = {
    method,
    signal: controller.signal,
    headers: { accept: 'application/json' },
  };
  if (body !== undefined) {
    options.headers['content-type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  return fetch(path, options)
    .then(async (response) => {
      const text = await response.text();
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new Error(`服务返回异常（${response.status}）`);
      }
      if (!response.ok) throw new Error(data?.error?.message || `请求失败（${response.status}）`);
      return data;
    })
    .catch((error) => {
      if (error?.name === 'AbortError') throw new Error('请求超时');
      throw error;
    })
    .finally(() => clearTimeout(timer));
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
}

function setNotice(message = '', type = '', { html = false } = {}) {
  const node = $('miniNotice');
  if (!node) return;
  node.hidden = !message;
  node.className = `mini-notice ${type}`.trim();
  node.innerHTML = html ? message : escapeHtml(message);
}

function sourcesLabel() {
  const enabled = state.engines.filter((engine) => engine.enabled !== false);
  return `${enabled.length} 个源`;
}

function hitSourceCount() {
  const labels = new Set();
  for (const result of state.ranked) {
    for (const label of result.sourceLabels || []) {
      labels.add(String(label).split(' · ')[0]);
    }
  }
  return labels.size;
}

function updateSummary(text) {
  const node = $('miniSummary');
  if (node) node.textContent = text;
}

function showSkeleton(count = 4) {
  const list = $('miniList');
  const best = $('miniBest');
  if (best) best.hidden = true;
  list.innerHTML = `<div class="mini-loading">${Array.from({ length: count }, () => '<div class="mini-skeleton"></div>').join('')}</div>`;
}

function showPlaceholder() {
  const list = $('miniList');
  const best = $('miniBest');
  if (best) best.hidden = true;
  list.innerHTML = '<div class="mini-placeholder"><p>一个关键词，搜遍公开索引。</p><span>⌘K 聚焦 · 回车搜索</span></div>';
}

function setBusy(value) {
  state.busy = value;
  const button = $('miniSearchButton');
  if (button) {
    button.disabled = value;
    button.textContent = value ? '搜索中' : '搜索';
  }
}

function sourceTextFor(result) {
  const labels = result.sourceLabels || [];
  return labels.length ? labels.join(' · ') : '公开索引';
}

function renderBest(best) {
  const section = $('miniBest');
  if (!best) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  $('miniScore').innerHTML = `${best.score}<small>分</small>`;
  $('miniTitle').textContent = best.title;
  const meta = [];
  meta.push(sourceTextFor(best));
  if (best.size) meta.push(formatSize(best.size));
  if (best.datetime) meta.push(formatDate(best.datetime));
  if (best.verified?.ok) meta.push('链接有效');
  if (best.dead) meta.push('已失效');
  if (best.passcode) meta.push(`提取码 ${best.passcode}`);
  $('miniMeta').textContent = meta.join(' · ');
  const save = document.querySelector('#miniActions [data-action="save"]');
  if (save) {
    save.dataset.id = best.id;
    save.disabled = Boolean(best.dead) || state.saved.has(best.id);
    save.textContent = best.dead ? '已失效' : state.saved.has(best.id) ? '已转存' : '转存';
  }
  const copy = document.querySelector('#miniActions [data-action="copy"]');
  if (copy) copy.dataset.id = best.id;
  const open = $('miniOpen');
  open.href = best.url;
}

function renderList() {
  const listNode = $('miniList');
  const items = state.ranked.filter((item) => !item.dead && item.id !== state.best?.id).slice(0, 40);
  if (!items.length) {
    listNode.innerHTML = state.ranked.length
      ? '<div class="mini-placeholder"><p>没有更多结果</p><span>换个关键词试试</span></div>'
      : '<div class="mini-placeholder"><p>没有找到相关资源</p><span>试试更短的关键词</span></div>';
    return;
  }
  listNode.innerHTML = items.map((result) => {
    const meta = [];
    meta.push(escapeHtml(sourceTextFor(result)));
    if (result.size) meta.push(escapeHtml(formatSize(result.size)));
    if (result.datetime) meta.push(escapeHtml(formatDate(result.datetime)));
    if (result.verified?.ok) meta.push('<span class="ok">有效</span>');
    if (result.dead) meta.push('<span class="danger">失效</span>');
    if (result.passcode) meta.push(`码 ${escapeHtml(result.passcode)}`);
    if (result.copyCount) meta.push(`+${result.copyCount}`);
    const saved = state.saved.has(result.id);
    return `
      <article class="mini-row ${saved ? 'is-saved' : ''}" data-id="${escapeHtml(result.id)}">
        <div class="mini-row-main">
          <h3 class="mini-row-title">${escapeHtml(result.title)}</h3>
          <div class="mini-row-meta">${meta.join(' · ')}</div>
        </div>
        <span class="mini-row-score">${result.score}</span>
        <div class="mini-row-actions">
          <button type="button" data-action="save" data-id="${escapeHtml(result.id)}" title="${saved ? '已转存' : '转存'}" aria-label="${saved ? '已转存' : '转存'}" ${saved ? 'disabled' : ''}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v8m0 0 3-3m-3 3L7 8"></path><path d="M4 14v1.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V14"></path></svg>
          </button>
          <button type="button" data-action="copy" data-id="${escapeHtml(result.id)}" title="复制链接" aria-label="复制链接">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="9" height="9" rx="1.5"></rect><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7"></path></svg>
          </button>
          <a href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer" title="打开分享页" aria-label="打开分享页">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4h5v5M16 4l-7 7"></path><path d="M16 11v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h4"></path></svg>
          </a>
        </div>
      </article>`;
  }).join('');
}

function applyRanked(data) {
  state.ranked = Array.isArray(data.results) ? data.results : [];
  state.best = data.best || state.ranked[0] || null;
  renderBest(state.best);
  renderList();
  updateSummary(state.ranked.length ? `${state.ranked.length} 条结果 · ${hitSourceCount()} 个源命中` : '没有找到结果');
}

async function rankNow(searchId) {
  if (searchId !== state.searchId) return null;
  const data = await api('/api/rank', {
    method: 'POST',
    body: { q: state.query, results: state.raw, limit: 120 },
    timeout: 30_000,
  });
  if (searchId !== state.searchId) return null;
  applyRanked(data);
  return data;
}

function scheduleRank(searchId) {
  clearTimeout(state.rankTimer);
  state.rankTimer = setTimeout(() => {
    rankNow(searchId).catch(() => {});
  }, 120);
}

async function verifyTop(searchId) {
  const top = state.ranked.filter((item) => !item.dead).slice(0, Math.min(6, Number(state.config?.verifyTop || 0)));
  if (!top.length) return;
  try {
    const data = await api('/api/verify', {
      method: 'POST',
      body: { items: top.map((item) => ({ url: item.url, passcode: item.passcode, title: item.title })) },
      timeout: 40_000,
    });
    if (searchId !== state.searchId) return;
    const map = new Map();
    for (const item of Array.isArray(data.results) ? data.results : []) {
      const id = pwdIdFromUrl(item.url);
      if (id) map.set(id, item);
    }
    state.raw = state.raw.map((item) => {
      const verified = map.get(pwdIdFromUrl(item.url));
      if (!verified) return item;
      return {
        ...item,
        verified,
        verifiedTitle: verified.ok ? verified.title : item.verifiedTitle,
        size: verified.ok && verified.size ? verified.size : item.size,
        firstFileName: verified.ok && verified.firstFileName ? verified.firstFileName : item.firstFileName,
      };
    });
    await rankNow(searchId);
  } catch {
    // 校验失败不影响搜索。
  }
}

async function search(rawQuery) {
  const query = cleanKeyword(rawQuery);
  if (!query) {
    $('miniInput').focus();
    return;
  }
  const searchId = ++state.searchId;
  state.query = query;
  state.raw = [];
  state.ranked = [];
  state.best = null;
  state.saved.clear();
  state.sourceDone = 0;
  state.sourceErrors = 0;
  $('miniInput').value = query;
  $('miniSearchButton').disabled = true;
  setBusy(true);
  setNotice('');
  showSkeleton();
  updateSummary('正在搜索…');
  try {
    const next = new URL(window.location.href);
    next.searchParams.set('q', query);
    history.replaceState(null, '', next);
  } catch {
    // 忽略。
  }

  const active = state.engines.filter((engine) => engine.enabled !== false);
  state.sourceTotal = active.length;
  if (!active.length) {
    setBusy(false);
    setNotice('没有启用的搜索源，请到完整版设置。', 'is-error');
    showPlaceholder();
    return;
  }

  await Promise.allSettled(active.map(async (engine) => {
    try {
      const data = await api('/api/search', {
        method: 'POST',
        body: { q: query, engine: engine.id },
        timeout: 70_000,
      });
      if (searchId !== state.searchId) return;
      state.raw.push(...(data.results || []).map((item) => ({ ...item, source: item.source || engine.id })));
      scheduleRank(searchId);
    } catch {
      if (searchId === state.searchId) state.sourceErrors += 1;
    } finally {
      if (searchId === state.searchId) {
        state.sourceDone += 1;
        $('miniSource').textContent = `${state.sourceDone}/${state.sourceTotal} 个源`;
      }
    }
  }));

  if (searchId !== state.searchId) return;
  try {
    await rankNow(searchId);
    await verifyTop(searchId);
  } catch (error) {
    if (searchId === state.searchId) {
      setNotice(error.message || '搜索失败，请稍后重试', 'is-error');
    }
  } finally {
    if (searchId === state.searchId) {
      setBusy(false);
      $('miniSource').textContent = `${state.sourceTotal} 个源`;
      if (!state.ranked.length) {
        updateSummary('没有找到结果');
        if (state.sourceErrors === state.sourceTotal) {
          setNotice('搜索源暂时不可用，稍后再试或检查完整版设置。', 'is-error');
        }
      }
    }
  }
}

function findResult(id) {
  for (const result of state.ranked) {
    if (result.id === id) return result;
    for (const copy of result.copies || []) {
      if (copy.id === id) return { ...copy, title: result.title };
    }
  }
  return null;
}

function buildCopy(result) {
  if (!result) return '';
  return result.passcode ? `${result.url}\n提取码：${result.passcode}` : result.url;
}

async function copyResult(id) {
  const result = findResult(id);
  if (!result) return;
  const ok = await copyText(buildCopy(result));
  toast(ok ? '已复制' : '复制失败', ok ? '' : 'error');
}

async function saveResult(id) {
  const result = findResult(id);
  if (!result) return;
  if (state.saved.has(result.id)) {
    toast('已经转存过了');
    return;
  }
  if (!state.config?.hasCookie) {
    setNotice('转存需要在完整版里配置夸克 Cookie。<button type="button" class="mini-link" data-action="open-settings">去设置</button>', 'is-error', { html: true });
    return;
  }
  const buttons = document.querySelectorAll(`[data-action="save"][data-id="${CSS.escape(result.id)}"]`);
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const data = await api('/api/quark/save', {
      method: 'POST',
      body: { url: result.url, passcode: result.passcode || '', title: result.title },
      timeout: 90_000,
    });
    state.saved.add(result.id);
    renderBest(state.best);
    renderList();
    toast(`已保存 · ${data.fileCount || 0} 个文件`);
  } catch (error) {
    setNotice(error.message, 'is-error');
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function onDocumentClick(event) {
  const actionNode = event.target.closest('[data-action]');
  if (!actionNode) return;
  const action = actionNode.dataset.action;
  if (action === 'open') return;
  const id = actionNode.dataset.id;
  switch (action) {
    case 'paste':
      event.preventDefault();
      pasteAndSearch();
      break;
    case 'open-main':
      event.preventDefault();
      window.open(`/?q=${encodeURIComponent(state.query)}`, '_blank', 'noopener');
      break;
    case 'open-settings':
      event.preventDefault();
      window.open('/?settings=1', '_blank', 'noopener');
      break;
    case 'copy':
      event.preventDefault();
      if (id) copyResult(id);
      break;
    case 'save':
      event.preventDefault();
      if (id) saveResult(id);
      break;
    default:
      break;
  }
}

async function pasteAndSearch() {
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      toast('剪贴板是空的');
      return;
    }
    const keyword = cleanKeyword(text);
    $('miniInput').value = keyword;
    search(keyword);
  } catch {
    toast('无法读取剪贴板，请手动粘贴', 'error');
    $('miniInput').focus();
  }
}

function bindEvents() {
  $('miniSearch').addEventListener('submit', (event) => {
    event.preventDefault();
    search($('miniInput').value);
  });
  $('miniInput').addEventListener('paste', () => {
    setTimeout(() => {
      const value = $('miniInput').value;
      if (value.trim()) {
        const keyword = cleanKeyword(value);
        $('miniInput').value = keyword;
        if (keyword) search(keyword);
      }
    }, 30);
  });
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.activeElement === $('miniInput')) {
      $('miniInput').value = '';
      $('miniInput').blur();
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      $('miniInput').focus();
      $('miniInput').select();
    }
  });
}

async function init() {
  try {
    setTheme(localStorage.getItem('qh-theme') || 'light');
  } catch {
    setTheme('light');
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('pip') === '1' || window !== window.top) document.body.classList.add('is-pip');
  bindEvents();

  const results = await Promise.allSettled([api('/api/health'), api('/api/config')]);
  if (results[0].status === 'fulfilled') {
    state.engines = results[0].value.engines || [];
    $('miniSource').textContent = sourcesLabel();
  }
  if (results[1].status === 'fulfilled') state.config = results[1].value.config;

  const initial = params.get('q');
  if (initial) {
    const keyword = cleanKeyword(initial);
    $('miniInput').value = keyword;
    search(keyword);
  } else {
    $('miniInput').focus();
  }
}

init();
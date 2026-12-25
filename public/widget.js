const $ = (id) => document.getElementById(id);
let apiBridge = window.widgetAPI || null;

async function resolveBridge() {
  if (apiBridge) return;
  if (window.pywebview?.api) {
    apiBridge = window.pywebview.api;
    return;
  }
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (!apiBridge && window.pywebview?.api) apiBridge = window.pywebview.api;
      resolve();
    };
    window.addEventListener('pywebviewready', finish, { once: true });
    setTimeout(finish, 700);
  });
}

const state = {
  config: null,
  engines: [],
  sources: new Map(),
  mode: 'all',
  query: '',
  raw: [],
  ranked: [],
  best: null,
  saved: new Set(),
  searchId: 0,
  rankTimer: null,
  busy: false,
  ready: false,
  sourcePanelOpen: false,
  visibleLimit: 40,
};

const MODE_META = {
  all: {
    eyebrow: '资源搜索',
    title: '想找什么？',
    sub: () => '影视、游戏与更多公开资源，一次搜索。',
    placeholder: '搜索电影、剧集、游戏、课程…',
    suggestions: ['流浪地球', '三体', '黑神话', '艾尔登法环'],
  },
  film: {
    eyebrow: '影视资源',
    title: '找一部好片',
    sub: (count) => `${count} 个影视来源，覆盖电影、剧集与动漫。`,
    placeholder: '搜索电影、剧集、动漫…',
    suggestions: ['流浪地球', '三体', '庆余年', '狂飙'],
  },
  game: {
    eyebrow: '游戏资源',
    title: '找一款游戏',
    sub: (count) => `${count} 个游戏来源，包含 PC、Switch 与复古资源。`,
    placeholder: '搜索 PC、Switch、掌机游戏…',
    suggestions: ['黑神话', '艾尔登法环', '塞尔达传说', '赛博朋克2077'],
  },
};

const ICONS = {
  save: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10m0 0 4-4m-4 4-4-4"></path><path d="M5 16.5v1.8A1.7 1.7 0 0 0 6.7 20h10.6a1.7 1.7 0 0 0 1.7-1.7v-1.8"></path></svg>',
  check: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.1 4.1L18.5 7.7"></path></svg>',
  copy: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"></rect><path d="M16 8V6.8A1.8 1.8 0 0 0 14.2 5H6.8A1.8 1.8 0 0 0 5 6.8v7.4A1.8 1.8 0 0 0 6.8 16H8"></path></svg>',
  open: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8.5 8.5"></path><path d="M20 14v4.2A1.8 1.8 0 0 1 18.2 20H5.8A1.8 1.8 0 0 1 4 18.2V5.8A1.8 1.8 0 0 1 5.8 4H10"></path></svg>',
};

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
    .replace(/[《》【】[\]（）()「」『』]/g, ' ')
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
  if (apiBridge?.writeClipboard) {
    try {
      await apiBridge.writeClipboard(text);
      return true;
    } catch {
      // 继续走浏览器兜底。
    }
  }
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

async function readClipboard() {
  if (apiBridge?.readClipboard) {
    try {
      return await apiBridge.readClipboard();
    } catch {
      // 继续走浏览器兜底。
    }
  }
  return navigator.clipboard.readText();
}

function toast(message, type = '') {
  const region = $('toastRegion');
  if (!region) return;
  const node = document.createElement('div');
  node.className = `toast ${type === 'error' ? 'is-error' : type}`.trim();
  node.textContent = message;
  region.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 200);
  }, 2400);
}

function setView(view) {
  document.body.dataset.view = view;
}

function setBusy(value) {
  state.busy = value;
  document.body.classList.toggle('is-searching', value);
  $('searchButton')?.setAttribute('aria-busy', value ? 'true' : 'false');
}

function setNotice(message = '', type = '', actionLabel = '') {
  const node = $('notice');
  if (!node) return;
  node.hidden = !message;
  node.className = `notice ${type === 'error' ? 'is-error' : type}`.trim();
  if (!message) {
    node.replaceChildren();
    return;
  }
  node.innerHTML = `<span class="notice-text">${escapeHtml(message)}</span>${actionLabel ? `<button type="button" data-action="settings">${escapeHtml(actionLabel)}</button>` : ''}`;
}

function updateClearButton() {
  const input = $('searchInput');
  const clear = $('clearButton');
  if (clear) clear.hidden = !input.value;
}

function notifyNativeTheme(theme) {
  if (!apiBridge?.setTheme) return;
  try {
    Promise.resolve(apiBridge.setTheme(theme)).catch(() => {});
  } catch {
    // 浏览器预览或旧版宿主没有原生材质接口。
  }
}

function setTheme(theme) {
  const value = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = value;
  try {
    localStorage.setItem('qh-widget-theme', value);
  } catch {
    // 忽略存储失败。
  }
  notifyNativeTheme(value);
  const button = $('themeButton');
  if (button) button.title = value === 'dark' ? '切换到浅色' : '切换到深色';
}

function initTheme() {
  let stored = null;
  try {
    stored = localStorage.getItem('qh-widget-theme');
  } catch {
    stored = null;
  }
  if (stored === 'light' || stored === 'dark') {
    setTheme(stored);
    return;
  }
  const system = window.matchMedia?.('(prefers-color-scheme: dark)');
  setTheme(system?.matches ? 'dark' : 'light');
  system?.addEventListener?.('change', (event) => {
    try {
      if (localStorage.getItem('qh-widget-theme')) return;
    } catch {
      // 忽略。
    }
    setTheme(event.matches ? 'dark' : 'light');
  });
}

function loadRecent() {
  try {
    const value = JSON.parse(localStorage.getItem('qh-widget-recent') || '[]');
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string').slice(0, 4) : [];
  } catch {
    return [];
  }
}

function remember(query) {
  if (!query) return;
  const recent = [query, ...loadRecent().filter((item) => item !== query)].slice(0, 4);
  try {
    localStorage.setItem('qh-widget-recent', JSON.stringify(recent));
  } catch {
    // 忽略存储失败。
  }
  renderRecent();
}

function renderRecent() {
  const row = $('recentRow');
  if (!row) return;
  const recent = loadRecent();
  if (!recent.length) {
    row.hidden = true;
    row.replaceChildren();
    return;
  }
  row.hidden = false;
  row.innerHTML = `<span class="recent-label"><svg class="icon recent-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"></circle><path d="M12 7.2v5l3.1 1.9"></path></svg>最近</span>${recent.map((item) => `<button type="button" class="recent-link" data-query="${escapeHtml(item)}">${escapeHtml(item)}</button>`).join('')}`;
}

function renderSuggestions() {
  const container = $('suggestions');
  if (!container) return;
  const meta = MODE_META[state.mode] || MODE_META.all;
  container.innerHTML = meta.suggestions
    .map((item) => `<button type="button" class="chip" data-query="${escapeHtml(item)}">${escapeHtml(item)}</button>`)
    .join('');
}

function renderModeChrome() {
  const meta = MODE_META[state.mode] || MODE_META.all;
  const count = modeEngines().length;
  document.body.dataset.mode = state.mode;
  if ($('heroEyebrow')) $('heroEyebrow').textContent = meta.eyebrow;
  if ($('heroTitle')) $('heroTitle').textContent = meta.title;
  if ($('heroSub')) $('heroSub').textContent = meta.sub(count);
  if ($('searchInput')) $('searchInput').placeholder = meta.placeholder;
  if ($('brandSource')) $('brandSource').textContent = `${count} 个源`;
  if ($('filmSourceCount')) $('filmSourceCount').textContent = `${categoryCount('film')} 个来源`;
  if ($('gameSourceCount')) $('gameSourceCount').textContent = `${categoryCount('game')} 个来源`;
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    const active = tab.dataset.mode === state.mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.library-card').forEach((card) => {
    card.classList.toggle('is-active', card.dataset.mode === state.mode);
  });
  renderSuggestions();
}

function validMode(value) {
  return Object.prototype.hasOwnProperty.call(MODE_META, value) ? value : 'all';
}

function readSavedMode() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('mode');
    if (fromUrl && Object.prototype.hasOwnProperty.call(MODE_META, fromUrl)) return fromUrl;
    const stored = localStorage.getItem('qh-widget-mode');
    if (stored && Object.prototype.hasOwnProperty.call(MODE_META, stored)) return stored;
  } catch {
    // 忽略存储 / URL 解析失败。
  }
  return 'all';
}

function applyMode(value, { focus = false } = {}) {
  const mode = validMode(value);
  if (mode === state.mode) {
    if (focus && $('searchInput')) $('searchInput').focus();
    return;
  }
  state.mode = mode;
  try {
    localStorage.setItem('qh-widget-mode', mode);
  } catch {
    // 忽略存储失败。
  }
  document.body.dataset.mode = mode;
  setSourcePanel(false);
  state.searchId += 1;
  clearTimeout(state.rankTimer);
  initSources();
  renderModeChrome();
  renderSourceBar();
  renderSourcePanel();
  const hasActiveSearch = Boolean(state.query) && document.body.dataset.view !== 'idle';
  if (hasActiveSearch) {
    search(state.query);
  } else {
    state.raw = [];
    state.ranked = [];
    state.best = null;
    state.saved.clear();
    if ($('results')) $('results').replaceChildren();
    setBusy(false);
    setNotice('');
    resetSourceStatuses();
    setView('idle');
    renderSourceBar();
    updateFooter();
    syncUrlState();
  }
  if (focus && $('searchInput')) $('searchInput').focus();
}

function syncUrlState() {
  try {
    const next = new URL(window.location.href);
    if (state.query) next.searchParams.set('q', state.query);
    else next.searchParams.delete('q');
    if (state.mode && state.mode !== 'all') next.searchParams.set('mode', state.mode);
    else next.searchParams.delete('mode');
    history.replaceState(null, '', next);
  } catch {
    // 忽略。
  }
}

function enabledEngines() {
  return state.engines.filter((engine) => engine.enabled !== false);
}

function categoryCount(mode) {
  if (mode === 'all') return enabledEngines().length;
  return enabledEngines().filter((engine) => Array.isArray(engine.categories) && engine.categories.includes(mode)).length;
}

function modeEngines() {
  if (state.mode === 'all') return enabledEngines();
  return enabledEngines().filter((engine) => Array.isArray(engine.categories) && engine.categories.includes(state.mode));
}

function initSources() {
  state.sources = new Map();
  for (const engine of modeEngines()) {
    state.sources.set(engine.id, {
      id: engine.id,
      name: engine.shortName || engine.name,
      fullName: engine.name,
      status: 'idle',
      count: 0,
      ms: 0,
      error: '',
    });
  }
}

function resetSourceStatuses() {
  for (const source of state.sources.values()) {
    Object.assign(source, { status: 'idle', count: 0, ms: 0, error: '' });
  }
}

function sourceDotClass(source) {
  if (source.status === 'running') return 'is-running';
  if (source.status === 'error') return 'is-error';
  if (source.status === 'ok') return source.count > 0 ? 'is-ok' : 'is-empty';
  return state.ready ? 'is-ready' : 'is-idle';
}

function hitSourceCount() {
  let count = 0;
  for (const source of state.sources.values()) {
    if (source.status === 'ok' && source.count > 0) count += 1;
  }
  return count;
}

function renderSourceBar() {
  const dots = $('sourceDots');
  const text = $('sourceText');
  const summary = $('sourceSummary');
  if (!dots || !text) return;
  const sources = [...state.sources.values()];
  dots.innerHTML = sources.map((source) => `<span class="source-dot ${sourceDotClass(source)}" title="${escapeHtml(source.name)}"></span>`).join('');

  const total = sources.length;
  let label = '正在连接搜索源…';
  if (state.ready) {
    if (state.busy) {
      const done = sources.filter((source) => source.status !== 'running' && source.status !== 'idle').length;
      label = `正在搜索 ${done}/${total}${state.raw.length ? ` · ${state.raw.length} 条` : ''}`;
    } else if (document.body.dataset.view === 'idle') {
      label = `${total} 个来源已就绪`;
    } else if (state.ranked.length) {
      label = `${hitSourceCount()} 个来源命中 · ${state.raw.length} 条原始结果`;
    } else if (document.body.dataset.view === 'empty') {
      label = `${total} 个来源已完成 · 没有结果`;
    } else {
      label = `${total} 个来源`;
    }
  }
  text.textContent = label;
  if (summary) {
    summary.setAttribute('aria-label', `${label}，查看来源状态`);
    summary.disabled = !total;
  }
  if (state.sourcePanelOpen) renderSourcePanel();
}

function sourceMetaText(source) {
  if (!state.ready) return '连接中';
  if (source.status === 'running') return '搜索中…';
  if (source.status === 'error') return source.error || '失败';
  if (source.status === 'ok') return `${source.count} 条${source.ms ? ` · ${source.ms}ms` : ''}`;
  return '待命';
}

function renderSourcePanel() {
  const panel = $('sourcePanel');
  if (!panel) return;
  const sources = [...state.sources.values()];
  const modeLabel = state.mode === 'film' ? '影视来源' : state.mode === 'game' ? '游戏来源' : '全部来源';
  panel.innerHTML = `<div class="source-panel-head"><strong>${modeLabel}</strong><span>${sources.length} 个入口</span></div>${sources.length
    ? sources.map((source) => {
      const statusClass = source.status === 'ok' && source.count > 0 ? 'is-ok' : source.status === 'error' ? 'is-error' : '';
      return `<div class="source-item" title="${escapeHtml(source.fullName)}"><span class="source-dot ${sourceDotClass(source)}"></span><span class="source-item-name">${escapeHtml(source.name)}</span><span class="source-item-meta ${statusClass}">${escapeHtml(sourceMetaText(source))}</span></div>`;
    }).join('')
    : '<div class="source-item"><span class="source-item-name">没有启用的搜索源</span></div>'}`;
}

function positionSourcePanel() {
  const panel = $('sourcePanel');
  const summary = $('sourceSummary');
  const widget = $('widget');
  if (!panel || !summary || !widget) return;
  const widgetRect = widget.getBoundingClientRect();
  const summaryRect = summary.getBoundingClientRect();
  const belowTop = Math.max(46, Math.round(summaryRect.bottom - widgetRect.top + 8));
  const availableBelow = widgetRect.bottom - summaryRect.bottom - 14;
  const panelHeight = Math.min(panel.scrollHeight || 0, 352);
  if (availableBelow < panelHeight) {
    const aboveTop = Math.round(summaryRect.top - widgetRect.top - panelHeight - 8);
    panel.style.top = `${Math.max(46, aboveTop)}px`;
  } else {
    panel.style.top = `${belowTop}px`;
  }
}

function setSourcePanel(open) {
  const panel = $('sourcePanel');
  const summary = $('sourceSummary');
  if (!panel || !summary) return;
  state.sourcePanelOpen = Boolean(open);
  panel.hidden = !state.sourcePanelOpen;
  summary.setAttribute('aria-expanded', state.sourcePanelOpen ? 'true' : 'false');
  if (state.sourcePanelOpen) {
    renderSourcePanel();
    positionSourcePanel();
  }
}

function showSkeleton() {
  const results = $('results');
  results.innerHTML = `
    <div class="skeleton skeleton-best">
      <div class="skeleton-line short"></div>
      <div class="skeleton-line medium"></div>
      <div class="skeleton-line"></div>
    </div>
    <div class="skeleton-list">
      ${Array.from({ length: 4 }, () => '<div class="skeleton skeleton-row"></div>').join('')}
    </div>`;
}

function renderEmpty() {
  $('results').innerHTML = `
    <div class="empty-state">
      <div class="empty-icon"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3"></circle><path d="m15.5 15.5 4.3 4.3"></path></svg></div>
      <h3>没有找到相关资源</h3>
      <p>换一个更短的关键词，或者<br>切换「影视 / 游戏」分类试试。</p>
    </div>`;
}

function sourceTextFor(result) {
  const labels = Array.isArray(result?.sourceLabels) ? result.sourceLabels : [];
  const names = labels.map((label) => String(label).split(' · ')[0]).filter(Boolean);
  if (names.length) return [...new Set(names)].slice(0, 2).join(' · ');
  return result?.source ? String(result.source) : '公开索引';
}

function bestMetaHtml(best) {
  const pills = [];
  pills.push(`<span class="meta-pill is-source">${escapeHtml(sourceTextFor(best))}</span>`);
  if (best.size) pills.push(`<span class="meta-pill">${escapeHtml(formatSize(best.size))}</span>`);
  if (best.datetime) pills.push(`<span class="meta-pill">${escapeHtml(formatDate(best.datetime))}</span>`);
  if (best.verified?.ok) pills.push('<span class="meta-pill is-ok">链接有效</span>');
  if (best.dead) pills.push('<span class="meta-pill">已失效</span>');
  if (best.passcode) pills.push(`<span class="meta-pill">提取码 ${escapeHtml(best.passcode)}</span>`);
  return pills.join('');
}

function renderBest(best) {
  if (!best) return '';
  const saved = state.saved.has(best.id);
  const disabled = Boolean(best.dead) || saved;
  const hasCookie = Boolean(state.config?.hasCookie);
  const actionLabel = best.dead ? '已失效' : saved ? '已转存' : '转存';
  const score = Math.max(0, Math.min(100, Math.round(Number(best.score) || 0)));
  const saveTitle = hasCookie ? '' : ' title="转存前需要先配置夸克 Cookie"';
  return `
    <section class="best" aria-label="最佳匹配">
      <div class="best-top">
        <div class="best-main">
          <p class="best-label">最佳匹配</p>
          <h2>${escapeHtml(best.title)}</h2>
          ${best.description ? `<p class="best-desc">${escapeHtml(best.description)}</p>` : ''}
        </div>
        <div class="score-ring" style="--value:${score}" title="匹配度 ${score}"><span>${score}</span></div>
      </div>
      <div class="best-meta">${bestMetaHtml(best)}</div>
      <div class="best-actions">
        <button type="button" class="pill-button ${hasCookie ? 'primary' : ''}" data-action="save" data-id="${escapeHtml(best.id)}" ${disabled ? 'disabled' : ''}${saveTitle}>${saved ? ICONS.check : ICONS.save}${actionLabel}</button>
        <button type="button" class="pill-button ${hasCookie ? '' : 'primary'}" data-action="copy" data-id="${escapeHtml(best.id)}">${ICONS.copy}复制链接</button>
        <a class="pill-button quiet" href="${escapeHtml(best.url)}" target="_blank" rel="noopener noreferrer">${ICONS.open}打开</a>
      </div>
    </section>`;
}

function renderRow(result) {
  const saved = state.saved.has(result.id);
  const meta = [];
  meta.push(`<span class="meta-source">${escapeHtml(sourceTextFor(result))}</span>`);
  if (result.size) meta.push(`<span>${escapeHtml(formatSize(result.size))}</span>`);
  if (result.datetime) meta.push(`<span>${escapeHtml(formatDate(result.datetime))}</span>`);
  if (result.verified?.ok) meta.push('<span class="meta-ok">有效</span>');
  if (result.passcode) meta.push(`<span>码 ${escapeHtml(result.passcode)}</span>`);
  if (result.copyCount) meta.push(`<span>+${Number(result.copyCount)} 副本</span>`);
  const title = result.title || '';
  return `
    <article class="result-row ${saved ? 'is-saved' : ''}" data-id="${escapeHtml(result.id)}">
      <div class="result-main">
        <h3 class="result-title" title="${escapeHtml(title)}">${escapeHtml(title)}</h3>
        <div class="result-meta">${meta.join('<span class="meta-sep">·</span>')}</div>
      </div>
      <div class="result-actions">
        <button type="button" class="result-button ${saved ? 'is-saved' : ''}" data-action="save" data-id="${escapeHtml(result.id)}" title="${saved ? '已转存' : '转存'}" aria-label="${saved ? '已转存' : '转存'}" ${saved ? 'disabled' : ''}>${saved ? ICONS.check : ICONS.save}</button>
        <button type="button" class="result-button" data-action="copy" data-id="${escapeHtml(result.id)}" title="复制链接" aria-label="复制链接">${ICONS.copy}</button>
        <a class="result-button" href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer" title="打开分享页" aria-label="打开分享页">${ICONS.open}</a>
      </div>
    </article>`;
}

function renderResults() {
  const results = $('results');
  const scrollTop = results.scrollTop;
  const live = state.ranked.filter((item) => !item.dead && item.id !== state.best?.id);
  const items = live.slice(0, state.visibleLimit);
  const bestHtml = renderBest(state.best);
  const listHtml = items.length
    ? `<div class="list-head"><span class="list-title">更多结果</span><span class="list-count">共 ${state.ranked.length} 条</span></div><div class="result-list">${items.map(renderRow).join('')}</div>${live.length > items.length ? `<div class="load-more-wrap"><button type="button" class="load-more" data-action="more">显示更多（还有 ${live.length - items.length} 条）</button></div>` : ''}`
    : '';
  results.innerHTML = `${bestHtml}${listHtml}`;
  results.scrollTop = scrollTop;
}

function updateFooter() {
  const note = $('footerNote');
  if (!note) return;
  const view = document.body.dataset.view;
  if (view === 'idle' || view === 'searching') {
    note.textContent = '本地运行 · 结果来自公开分享';
  } else if (view === 'results') {
    const live = state.ranked.filter((item) => !item.dead && item.id !== state.best?.id);
    const shown = (state.best ? 1 : 0) + Math.min(state.visibleLimit, live.length);
    note.textContent = `已显示 ${shown} / ${state.ranked.length} 条去重结果`;
  } else {
    note.textContent = '本地运行 · 结果来自公开分享';
  }
}

function applyRanked(data) {
  state.ranked = Array.isArray(data.results) ? data.results : [];
  state.best = data.best || state.ranked[0] || null;
  if (state.ranked.length) {
    setView('results');
    renderResults();
  } else if (!state.busy) {
    setView('empty');
    renderEmpty();
  }
  renderSourceBar();
  updateFooter();
}

async function rankNow(searchId) {
  if (searchId !== state.searchId) return null;
  const data = await api('/api/rank', {
    method: 'POST',
    body: { q: state.query, results: state.raw, limit: 240 },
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
  }, 110);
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
    $('searchInput').focus();
    return;
  }
  setSourcePanel(false);
  const searchId = ++state.searchId;
  state.query = query;
  state.raw = [];
  state.ranked = [];
  state.best = null;
  state.saved.clear();
  state.visibleLimit = 40;
  $('searchInput').value = query;
  updateClearButton();
  setBusy(true);
  setNotice('');
  showSkeleton();
  setView('searching');
  syncUrlState();
  remember(query);

  for (const source of state.sources.values()) {
    Object.assign(source, { status: 'running', count: 0, ms: 0, error: '' });
  }
  renderSourceBar();
  updateFooter();

  const active = [...state.sources.values()];
  if (!active.length) {
    setBusy(false);
    setNotice('没有启用的搜索源，请到完整页面设置。', 'error', '打开设置');
    setView('empty');
    renderEmpty();
    renderSourceBar();
    return;
  }

  const tasks = active.map(async (source) => {
    const started = Date.now();
    try {
      const data = await api('/api/search', {
        method: 'POST',
        body: { q: query, engine: source.id },
        timeout: 70_000,
      });
      if (searchId !== state.searchId) return;
      source.status = 'ok';
      source.count = Array.isArray(data.results) ? data.results.length : 0;
      source.ms = Number(data.elapsed) || Date.now() - started;
      state.raw.push(...(data.results || []).map((item) => ({ ...item, source: item.source || source.id })));
      scheduleRank(searchId);
    } catch (error) {
      if (searchId !== state.searchId) return;
      source.status = 'error';
      source.error = error?.message || '请求失败';
      source.ms = Date.now() - started;
    } finally {
      if (searchId === state.searchId) {
        renderSourceBar();
        if (!state.raw.length) updateFooter();
      }
    }
  });

  await Promise.allSettled(tasks);

  if (searchId !== state.searchId) return;
  try {
    await rankNow(searchId);
    if (state.ranked.length) await verifyTop(searchId);
    if (searchId !== state.searchId) return;
    if (!state.ranked.length) {
      setView('empty');
      renderEmpty();
      const allFailed = active.every((source) => source.status === 'error');
      if (allFailed) {
        setNotice('搜索源暂时不可用，稍后再试或检查完整页面设置。', 'error', '查看设置');
      }
    } else {
      setView('results');
      renderResults();
    }
    updateFooter();
  } catch (error) {
    if (searchId === state.searchId) {
      setNotice(error?.message || '搜索失败，请稍后重试', 'error', '查看设置');
      setView('empty');
      renderEmpty();
    }
  } finally {
    if (searchId === state.searchId) {
      setBusy(false);
      renderSourceBar();
      updateFooter();
    }
  }
}

function clearSearch() {
  state.searchId += 1;
  clearTimeout(state.rankTimer);
  state.query = '';
  state.raw = [];
  state.ranked = [];
  state.best = null;
  state.saved.clear();
  state.visibleLimit = 40;
  $('searchInput').value = '';
  if ($('results')) $('results').replaceChildren();
  setBusy(false);
  setNotice('');
  resetSourceStatuses();
  setView('idle');
  syncUrlState();
  updateClearButton();
  renderSourceBar();
  updateFooter();
  $('searchInput').focus();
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
  toast(ok ? '已复制链接' : '复制失败', ok ? '' : 'error');
}

async function saveResult(id) {
  const result = findResult(id);
  if (!result) return;
  if (state.saved.has(result.id)) {
    toast('已经转存过了');
    return;
  }
  if (!state.config?.hasCookie) {
    setNotice('转存需要在完整页面里配置夸克 Cookie。', 'error', '打开设置');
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
    renderResults();
    updateFooter();
    toast(`已保存 · ${data.fileCount || 0} 个文件`);
  } catch (error) {
    setNotice(error?.message || '转存失败', 'error', '查看设置');
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function pasteAndSearch() {
  try {
    const text = await readClipboard();
    if (!text.trim()) {
      toast('剪贴板是空的');
      return;
    }
    const keyword = cleanKeyword(text);
    if (!keyword) {
      $('searchInput').focus();
      return;
    }
    $('searchInput').value = keyword;
    updateClearButton();
    search(keyword);
  } catch {
    toast('无法读取剪贴板，请手动粘贴', 'error');
    $('searchInput').focus();
  }
}

function openFull(path = '/') {
  const target = new URL(path, window.location.origin).toString();
  if (apiBridge?.openFull) {
    apiBridge.openFull(target);
    return;
  }
  window.open(target, '_blank', 'noopener');
}

function openSettings() {
  openFull('/?settings=1');
}

function setPinned(pinned) {
  const button = $('pinButton');
  if (!button) return;
  button.classList.toggle('is-active', Boolean(pinned));
  button.setAttribute('aria-pressed', pinned ? 'true' : 'false');
  button.title = pinned ? '已置顶' : '始终置顶';
}

function bindEvents() {
  $('searchForm').addEventListener('submit', (event) => {
    event.preventDefault();
    search($('searchInput').value);
  });

  $('searchInput').addEventListener('input', updateClearButton);
  $('searchInput').addEventListener('paste', () => {
    setTimeout(() => {
      const value = $('searchInput').value;
      if (!value.trim()) return;
      const keyword = cleanKeyword(value);
      $('searchInput').value = keyword;
      updateClearButton();
      if (keyword) search(keyword);
    }, 30);
  });

  document.addEventListener('click', (event) => {
    const actionNode = event.target.closest('[data-action]');
    if (actionNode) {
      const action = actionNode.dataset.action;
      const id = actionNode.dataset.id;
      if (action === 'copy') {
        event.preventDefault();
        if (id) copyResult(id);
        return;
      }
      if (action === 'save') {
        event.preventDefault();
        if (id) saveResult(id);
        return;
      }
      if (action === 'settings') {
        event.preventDefault();
        openSettings();
        return;
      }
      if (action === 'more') {
        event.preventDefault();
        state.visibleLimit += 40;
        renderResults();
        updateFooter();
        return;
      }
    }

    const modeNode = event.target.closest('button[data-mode]');
    if (modeNode) {
      event.preventDefault();
      applyMode(modeNode.dataset.mode, { focus: true });
      return;
    }

    const queryNode = event.target.closest('[data-query]');
    if (queryNode) {
      event.preventDefault();
      setSourcePanel(false);
      $('searchInput').value = queryNode.dataset.query || '';
      search($('searchInput').value);
      return;
    }

    if (!event.target.closest('#sourceSummary') && !event.target.closest('#sourcePanel')) {
      setSourcePanel(false);
    }
  });

  $('sourceSummary').addEventListener('click', (event) => {
    event.preventDefault();
    setSourcePanel(!state.sourcePanelOpen);
  });

  $('themeButton').addEventListener('click', () => {
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    setTheme(current === 'dark' ? 'light' : 'dark');
  });

  $('pinButton').addEventListener('click', async () => {
    if (!apiBridge?.togglePin) return;
    const pinned = await apiBridge.togglePin();
    setPinned(pinned);
  });

  $('hideButton').addEventListener('click', () => {
    if (apiBridge?.hide) apiBridge.hide();
  });

  $('settingsButton').addEventListener('click', openSettings);
  $('openFullButton').addEventListener('click', () => {
    openFull(state.query ? `/?q=${encodeURIComponent(state.query)}` : '/');
  });

  $('pasteButton').addEventListener('click', pasteAndSearch);
  $('clearButton').addEventListener('click', clearSearch);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (state.sourcePanelOpen) {
        setSourcePanel(false);
        return;
      }
      if (document.activeElement === $('searchInput')) {
        if ($('searchInput').value) clearSearch();
        else $('searchInput').blur();
      }
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      $('searchInput').focus();
      $('searchInput').select();
    }
  });

  window.addEventListener('resize', () => {
    if (state.sourcePanelOpen) positionSourcePanel();
  });
}

async function init() {
  await resolveBridge();
  document.body.classList.toggle('in-browser', !apiBridge);
  document.body.classList.toggle('browser-mode', !apiBridge);
  state.mode = readSavedMode();
  document.body.dataset.mode = state.mode;
  initTheme();

  if (!apiBridge) {
    const hide = $('hideButton');
    const pin = $('pinButton');
    if (hide) hide.hidden = true;
    if (pin) pin.hidden = true;
  } else if (apiBridge.onPinChanged) {
    apiBridge.onPinChanged((pinned) => setPinned(pinned));
  }

  bindEvents();
  renderRecent();
  setView('idle');

  const results = await Promise.allSettled([api('/api/health'), api('/api/config')]);
  if (results[0].status === 'fulfilled') {
    state.engines = Array.isArray(results[0].value.engines) ? results[0].value.engines : [];
    state.ready = true;
    initSources();
    renderModeChrome();
  } else {
    setNotice('无法连接本地搜索服务，请重新启动桌面组件。', 'error');
  }
  if (results[1].status === 'fulfilled') {
    state.config = results[1].value.config || null;
  }
  if (!state.engines.length && results[0].status === 'fulfilled') {
    setNotice('没有可用的搜索源，请到完整页面检查设置。', 'error', '打开设置');
  }

  if (apiBridge?.getState) {
    try {
      const winState = await apiBridge.getState();
      setPinned(Boolean(winState?.pinned));
    } catch {
      setPinned(true);
    }
  }

  renderSourceBar();
  renderSourcePanel();
  updateFooter();

  const params = new URLSearchParams(window.location.search);
  const initial = params.get('q');
  if (initial) {
    const keyword = cleanKeyword(initial);
    $('searchInput').value = keyword;
    updateClearButton();
    if (keyword) search(keyword);
  } else {
    $('searchInput').focus();
  }
}

init();

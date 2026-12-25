const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const STORAGE = {
  theme: 'qh-theme',
  recent: 'qh-recent',
};

const state = {
  config: null,
  account: null,
  health: null,
  engines: [],
  statuses: {},
  query: '',
  raw: [],
  ranked: [],
  best: null,
  searchId: 0,
  rankSeq: 0,
  rankTimer: null,
  searching: false,
  verifying: false,
  saved: new Set(),
  displayLimit: 20,
  filter: '',
  showDead: false,
  sortMode: 'score',
  clearCookie: false,
};

const ENGINE_FALLBACK = [
  { id: 'melost', name: '影盘社 Melost', shortName: '影盘社', description: '深度索引，最多 8 页 × 30 条夸克结果', color: '#0071e3', enabled: true, status: 'idle' },
  { id: 'meitizy', name: 'Meitizy 资源', shortName: 'Meitizy', description: '最多 4 页自动翻页，标题与文件简介一起返回', color: '#34c759', enabled: true, status: 'idle' },
  { id: 'yunso', name: '小云搜索', shortName: '小云', description: '新接口 30 条 + 旧版双页，夸克结果更新快', color: '#60a5fa', enabled: true, status: 'idle' },
  { id: 'ikantv', name: '爱看搜索', shortName: '爱看', description: '多网盘公开聚合接口，夸克结果稳定', color: '#ff9f0a', enabled: true, status: 'idle' },
  { id: 'haitunsou', name: '海豚搜索', shortName: '海豚', description: '站点 JSON 索引，标题与日期直接可取', color: '#5e5ce6', enabled: true, status: 'idle' },
  { id: 'kkv', name: '小悠家 KKV', shortName: '小悠家', description: '影视剧集，搜索页 + 详情页直链', color: '#64d2ff', enabled: true, status: 'idle' },
  { id: 'quarkres', name: '热门夸克资源', shortName: '热门', description: '热门夸克库，链接带实时校验', color: '#30d158', enabled: true, status: 'idle' },
  { id: 'amu', name: '阿木资源', shortName: '阿木', description: 'PC/Switch 游戏资源，夸克与百度直链', color: '#bf5af2', enabled: true, status: 'idle' },
  { id: 'panshare', name: 'PanShare 复古游戏', shortName: 'PanShare', description: '53 个复古游戏资源包，2 万+ 游戏名索引，夸克直链', color: '#ff375f', enabled: true, status: 'idle' },
  { id: 'panxiaozi', name: '盘小子', shortName: '盘小子', description: '搜索页 + 详情页直链，影视资源多', color: '#fbbf24', enabled: true, status: 'idle' },
  { id: 'pansou', name: '盘搜 PanSou', shortName: '盘搜', description: '公共聚合引擎，全量结果本地去重，可换成自建 PanSou 地址', color: '#2dd4bf', enabled: true, status: 'idle' },
  { id: 'qlf', name: 'QLF 盘搜镜像', shortName: 'QLF镜像', description: '87 插件 / 127 频道的 PanSou 镜像，与主实例互补', color: '#a78bfa', enabled: true, status: 'idle' },
  { id: 'xbkjz', name: '小宝网盘', shortName: '小宝', description: 'PanHub 插件聚合，直链多但响应较慢', color: '#38bdf8', enabled: true, status: 'idle' },
  { id: 'gugeso', name: '谷哥搜', shortName: '谷哥搜', description: '独立索引，SSE 搜索 + 批量解密夸克链接', color: '#fb7185', enabled: true, status: 'idle' },
  { id: 'haisou', name: '海搜', shortName: '海搜', description: 'API v2 索引，共享出口可能限流', color: '#f472b6', enabled: true, status: 'idle' },
];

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
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(value >= 10 ? 1 : 2)} ${units[unit]}`;
}

function formatDate(value = '') {
  if (!value) return '';
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return '';
  const days = Math.floor((Date.now() - time) / 86_400_000);
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  if (days < 30) return `${days} 天前`;
  return new Date(time).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function pwdIdFromUrl(value = '') {
  const match = String(value).match(/pan\.quark\.cn\/s\/([0-9A-Za-z]+)/i);
  return match?.[1] || '';
}

function truncate(value = '', length = 150) {
  const text = String(value || '').trim();
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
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
        throw new Error(`服务返回异常（HTTP ${response.status}）`);
      }
      if (!response.ok) {
        throw new Error(data?.error?.message || `请求失败（HTTP ${response.status}）`);
      }
      return data;
    })
    .catch((error) => {
      if (error?.name === 'AbortError') throw new Error('请求超时，请稍后重试');
      throw error;
    })
    .finally(() => clearTimeout(timer));
}

function toast(message, type = '') {
  const region = $('toastRegion');
  if (!region) return;
  const node = document.createElement('div');
  node.className = `toast ${type}`.trim();
  node.textContent = message;
  region.appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transform = 'translateY(6px)';
    setTimeout(() => node.remove(), 220);
  }, 3400);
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

function buildCopy(result) {
  if (!result) return '';
  if (!result.passcode) return result.url;
  return `${result.url}\n提取码：${result.passcode}`;
}

function getRecent() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE.recent) || '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

function addRecent(query) {
  const items = [query, ...getRecent().filter((item) => item !== query)].slice(0, 8);
  try {
    localStorage.setItem(STORAGE.recent, JSON.stringify(items));
  } catch {
    // 忽略本地存储失败。
  }
  renderRecent();
}

function renderRecent() {
  const row = $('recentRow');
  const list = $('recentList');
  if (!row || !list) return;
  const items = getRecent();
  row.hidden = !items.length;
  list.innerHTML = items
    .map((item) => `<button type="button" class="quick" data-query="${escapeHtml(item)}">${escapeHtml(item)}</button>`)
    .join('');
}

function setTheme(theme) {
  const finalTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = finalTheme;
  try {
    localStorage.setItem(STORAGE.theme, finalTheme);
  } catch {
    // 忽略。
  }
}

function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
}

function renderAccount() {
  const pill = $('accountPill');
  const text = $('accountPillText');
  if (!pill || !text) return;
  if (state.account?.nickname) {
    pill.hidden = false;
    text.textContent = state.account.nickname;
    pill.title = state.account.memberType ? `已连接夸克 · ${state.account.memberType}` : '已连接夸克';
  } else if (state.config?.hasCookie) {
    pill.hidden = false;
    text.textContent = 'Cookie 已保存';
    pill.title = 'Cookie 已保存，打开设置可测试连接';
  } else {
    pill.hidden = true;
  }
}

function engineStateText(engine) {
  const status = state.statuses[engine.id] || engine.status || 'idle';
  if (status === 'ok') return { key: 'ok', label: '完成' };
  if (status === 'running') return { key: 'running', label: '搜索中' };
  if (status === 'limited') return { key: 'limited', label: '限流' };
  if (status === 'timeout') return { key: 'timeout', label: '超时' };
  if (status === 'error') return { key: 'error', label: '失败' };
  if (status === 'disabled') return { key: '', label: '已关闭' };
  return { key: '', label: '待命' };
}

function renderEngines() {
  const grid = $('engineGrid');
  if (!grid) return;
  const engines = state.engines.length ? state.engines : ENGINE_FALLBACK;
  grid.innerHTML = engines.map((engine) => {
    const status = engineStateText(engine);
    const countText = status.key === 'ok'
      ? `<strong>${Number(engine.count || 0)}</strong> 条`
      : '';
    const latencyText = status.key === 'ok' && engine.latency
      ? `${(engine.latency / 1000).toFixed(1)}s`
      : '';
    return `
      <article class="engine-card" data-engine="${escapeHtml(engine.id)}" style="--engine-color:${escapeHtml(engine.color || '#2dd4bf')}">
        <div class="engine-head">
          <span class="engine-dot"></span>
          <span class="engine-name">${escapeHtml(engine.name)}</span>
          <span class="engine-state ${status.key}">${escapeHtml(status.label)}</span>
        </div>
        <p class="engine-desc">${escapeHtml(engine.description || '')}</p>
        <div class="engine-foot">
          <span class="engine-count">${countText}</span>
          <span class="engine-latency">${latencyText}</span>
        </div>
      </article>`;
  }).join('');
  updateEngineSummary();
}

function refreshEngineCard(engineId) {
  const engine = state.engines.find((item) => item.id === engineId);
  const card = document.querySelector(`[data-engine="${CSS.escape(engineId)}"]`);
  if (!engine || !card) return;
  const status = engineStateText(engine);
  const stateNode = card.querySelector('.engine-state');
  if (stateNode) {
    stateNode.className = `engine-state ${status.key}`;
    stateNode.textContent = status.label;
  }
  const countNode = card.querySelector('.engine-count');
  if (countNode) {
    if (status.key === 'ok') {
      countNode.innerHTML = `<strong>${Number(engine.count || 0)}</strong> 条`;
    } else {
      countNode.textContent = '';
    }
  }
  const latencyNode = card.querySelector('.engine-latency');
  if (latencyNode) {
    latencyNode.textContent = status.key === 'ok' && engine.latency
      ? `${(engine.latency / 1000).toFixed(1)}s`
      : '';
  }
  card.title = engine.lastError || '';
}

function updateEngineSummary() {
  const node = $('engineSummary');
  if (!node) return;
  const enabled = state.engines.filter((engine) => engine.enabled !== false).length;
  const done = state.engines.filter((engine) => ['ok', 'error', 'timeout', 'limited'].includes(state.statuses[engine.id])).length;
  if (state.searching && enabled) {
    node.textContent = `已完成 ${done} / ${enabled}`;
  } else if (state.ranked.length) {
    node.textContent = `${state.engines.filter((engine) => state.statuses[engine.id] === 'ok').length} 个源命中 · ${state.raw.length} 条原始结果`;
  } else {
    node.textContent = `${enabled} 个入口待命`;
  }
}

function setEngineStatus(engineId, status, { latency = 0, count = 0, error = '', enabled } = {}) {
  const engine = state.engines.find((item) => item.id === engineId);
  if (!engine) return;
  engine.status = status;
  engine.latency = latency;
  engine.count = count;
  engine.lastError = error;
  if (enabled !== undefined) engine.enabled = enabled;
  state.statuses[engineId] = status;
  state.statuses[`${engineId}:count`] = count;
  refreshEngineCard(engineId);
  renderStateEngines();
  updateEngineSummary();
}

function loadHealth() {
  return api('/api/health').then((data) => {
    state.health = data;
    state.engines = (data.engines || []).map((engine) => ({
      ...engine,
      status: engine.enabled === false ? 'disabled' : 'idle',
      count: 0,
      latency: 0,
      lastError: '',
    }));
    for (const engine of state.engines) {
      state.statuses[engine.id] = engine.status;
    }
    renderEngines();
    renderStateEngines();
  });
}

function loadConfig() {
  return api('/api/config').then((data) => {
    state.config = data.config;
    state.account = data.account;
    renderAccount();
  });
}

async function loadAccount() {
  if (!state.config?.hasCookie || state.account) return;
  try {
    const data = await api('/api/quark/me', { timeout: 25_000 });
    if (data.ok) {
      state.account = data.account;
      renderAccount();
    }
  } catch {
    // Cookie 可能过期，保留“已保存”状态，等用户主动测试。
  }
}

function renderStateEngines() {
  const node = $('stateEngines');
  if (!node) return;
  const active = state.engines.filter((engine) => engine.enabled !== false);
  node.innerHTML = active.map((engine) => {
    const status = state.statuses[engine.id] || 'idle';
    const labels = { idle: '待命', running: '连接中', ok: '已返回', limited: '限流', timeout: '超时', error: '失败' };
    return `<span class="state-engine ${status}"><span class="mini-dot"></span>${escapeHtml(engine.shortName || engine.name)} · ${labels[status] || status}</span>`;
  }).join('');
}

function showSearchState() {
  const section = $('searchState');
  if (!section) return;
  section.hidden = false;
  $('stateTitle').textContent = '正在并行搜索';
  $('stateDetail').textContent = '每个入口独立请求，先回来先排序。';
  $('stateCount').textContent = `0 / ${state.engines.filter((engine) => engine.enabled !== false).length}`;
  $('progressBar').style.width = '0%';
  renderStateEngines();
}

function updateProgress(done, total) {
  const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const bar = $('progressBar');
  if (bar) bar.style.width = `${percent}%`;
  const count = $('stateCount');
  if (count) count.textContent = `${done} / ${total}`;
  const title = $('stateTitle');
  if (title) title.textContent = done >= total ? '排序去重中' : `正在并行搜索 ${done} / ${total}`;
  const detail = $('stateDetail');
  if (detail) {
    detail.textContent = done >= total
      ? '正在合并重复分享，计算中文标题相似度。'
      : '每个入口独立请求，先回来先排序。';
  }
}

function hideSearchState() {
  const section = $('searchState');
  if (section) section.hidden = true;
}

function setSearching(value) {
  state.searching = value;
  const button = $('searchButton');
  if (!button) return;
  button.disabled = value;
  const label = button.querySelector('.button-label');
  if (label) label.textContent = value ? '搜索中…' : '多源搜索';
  updateEngineSummary();
}

function scheduleRank(searchId) {
  clearTimeout(state.rankTimer);
  state.rankTimer = setTimeout(() => {
    rankNow(searchId).catch((error) => toast(error.message, 'error'));
  }, 140);
}

async function rankNow(searchId) {
  if (searchId !== state.searchId) return null;
  const seq = ++state.rankSeq;
  const data = await api('/api/rank', {
    method: 'POST',
    body: { q: state.query, results: state.raw },
    timeout: 30_000,
  });
  if (seq !== state.rankSeq || searchId !== state.searchId) return null;
  applyRanked(data);
  return data;
}

function applyRanked(data) {
  state.ranked = Array.isArray(data.results) ? data.results : [];
  state.best = data.best || state.ranked[0] || null;
  renderBest();
  renderResults();
  updateEngineSummary();
  if (state.ranked.length) {
    $('emptySection').hidden = true;
    $('idlePanel').hidden = true;
  }
}

async function performSearch(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) {
    $('searchInput').focus();
    return;
  }
  if (!state.engines.length) {
    toast('搜索源还在加载，请稍等一秒', 'gold');
    return;
  }
  if (query.length > 80) {
    toast('关键词最多 80 个字符', 'error');
    return;
  }

  const searchId = ++state.searchId;
  state.query = query;
  state.raw = [];
  state.ranked = [];
  state.best = null;
  state.saved.clear();
  state.displayLimit = 20;
  state.filter = '';
  state.showDead = false;
  const filterInput = $('resultFilter');
  if (filterInput) filterInput.value = '';
  const showDeadInput = $('showDead');
  if (showDeadInput) showDeadInput.checked = false;
  const sortInput = $('sortSelect');
  if (sortInput) sortInput.value = 'score';
  state.sortMode = 'score';

  $('searchInput').value = query;
  document.body.classList.add('has-query');
  addRecent(query);
  try {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('q', query);
    history.replaceState(null, '', nextUrl);
  } catch {
    // 忽略。
  }

  setSearching(true);
  $('bestSection').hidden = true;
  $('resultsSection').hidden = true;
  $('emptySection').hidden = true;
  $('idlePanel').hidden = true;
  showSearchState();

  const active = state.engines.filter((engine) => engine.enabled !== false);
  if (!active.length) {
    setSearching(false);
    hideSearchState();
    showEmpty('没有启用的搜索源', '打开设置，至少启用一个搜索源。');
    return;
  }
  for (const engine of active) setEngineStatus(engine.id, 'running');

  let done = 0;
  await Promise.allSettled(active.map(async (engine) => {
    try {
      const data = await api('/api/search', {
        method: 'POST',
        body: { q: query, engine: engine.id },
        timeout: 70_000,
      });
      if (searchId !== state.searchId) return;
      const results = Array.isArray(data.results) ? data.results : [];
      state.raw.push(...results.map((result) => ({ ...result, source: result.source || engine.id })));
      setEngineStatus(engine.id, 'ok', { latency: data.elapsed || 0, count: results.length });
      scheduleRank(searchId);
    } catch (error) {
      if (searchId !== state.searchId) return;
      const limited = /429|限流|频繁/.test(error.message || '');
      const timeout = /超时|timeout/i.test(error.message || '');
      setEngineStatus(engine.id, limited ? 'limited' : timeout ? 'timeout' : 'error', { error: error.message });
    } finally {
      if (searchId === state.searchId) {
        done += 1;
        updateProgress(done, active.length);
      }
    }
  }));

  if (searchId !== state.searchId) return;
  await rankNow(searchId);

  if (state.ranked.length && Number(state.config?.verifyTop || 0) > 0) {
    await verifyTopResults(searchId);
  }

  if (searchId !== state.searchId) return;
  hideSearchState();
  setSearching(false);

  if (!state.ranked.length) {
    const failed = active.filter((engine) => state.statuses[engine.id] !== 'ok').length;
    if (failed === active.length) {
      showEmpty('搜索源都没有回来', '可能是公开实例限流或网络波动。稍后重试，或在设置里换一个 PanSou 后端。');
    } else {
      showEmpty('这次没捞到', '换一个更短的关键词，或者试试片名 + 年份 / 季数。');
    }
  } else {
    $('emptySection').hidden = true;
  }
}

async function verifyTopResults(searchId) {
  const top = state.ranked.filter((result) => !result.dead).slice(0, Math.max(1, Number(state.config.verifyTop || 8)));
  if (!top.length) return;
  state.verifying = true;
  $('stateTitle').textContent = '正在校验链接';
  $('stateDetail').textContent = '匿名读取夸克分享的标题、体积和文件数。';
  $('stateCount').textContent = `0 / ${top.length}`;
  $('progressBar').style.width = '0%';
  try {
    const data = await api('/api/verify', {
      method: 'POST',
      body: {
        items: top.map((result) => ({
          url: result.url,
          passcode: result.passcode,
          title: result.title,
        })),
      },
      timeout: 60_000,
    });
    if (searchId !== state.searchId) return;
    const verified = Array.isArray(data.results) ? data.results : [];
    const map = new Map();
    for (const item of verified) {
      const id = pwdIdFromUrl(item.url);
      if (id) map.set(id, item);
    }
    state.raw = state.raw.map((result) => {
      const id = pwdIdFromUrl(result.url);
      const check = map.get(id);
      if (!check) return result;
      return {
        ...result,
        verified: check,
        verifiedTitle: check.ok ? check.title : result.verifiedTitle,
        size: check.ok && check.size ? check.size : result.size,
        firstFileName: check.ok && check.firstFileName ? check.firstFileName : result.firstFileName,
      };
    });
    $('progressBar').style.width = '100%';
    $('stateCount').textContent = `${verified.length} / ${top.length}`;
    await rankNow(searchId);
    const dead = verified.filter((item) => item.ok === false && item.state !== 'error').length;
    if (dead) toast(`${dead} 条链接已失效，已沉底`, 'gold');
    else toast(`已校验 ${verified.filter((item) => item.ok).length} 条链接`, '');
  } catch (error) {
    toast(`链接校验跳过：${error.message}`, 'error');
  } finally {
    state.verifying = false;
  }
}

function showEmpty(title, text) {
  $('emptyTitle').textContent = title;
  $('emptyText').textContent = text;
  $('emptySection').hidden = false;
  $('idlePanel').hidden = true;
}

function renderBest() {
  const best = state.best;
  const section = $('bestSection');
  if (!best) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const card = $('bestCard');
  card.classList.toggle('is-dead', Boolean(best.dead));
  $('bestScoreValue').textContent = best.score;
  $('bestScore').style.setProperty('--score', best.score);
  $('bestTitle').textContent = best.title;

  const description = best.description || (
    best.verifiedTitle && best.verifiedTitle !== best.title ? `网盘内标题：${best.verifiedTitle}` : ''
  );
  const descNode = $('bestDesc');
  descNode.hidden = !description;
  descNode.textContent = description;

  const meta = [];
  for (const label of best.sourceLabels || []) {
    meta.push(`<span class="meta-chip accent">${escapeHtml(label)}</span>`);
  }
  if (best.size) meta.push(`<span class="meta-chip">${escapeHtml(formatSize(best.size))}</span>`);
  if (best.datetime) meta.push(`<span class="meta-chip">${escapeHtml(formatDate(best.datetime))}</span>`);
  if (best.verified?.ok) meta.push('<span class="meta-chip ok">链接有效</span>');
  if (best.dead) meta.push('<span class="meta-chip danger">链接已失效</span>');
  if (best.passcode) meta.push(`<span class="meta-chip gold">提取码 ${escapeHtml(best.passcode)}</span>`);
  if (best.copyCount) meta.push(`<span class="meta-chip">另有 ${best.copyCount} 个副本</span>`);
  $('bestMeta').innerHTML = meta.join('');

  $('bestReasons').innerHTML = (best.reasons || [])
    .slice(0, 4)
    .map((reason) => `<span class="reason">${escapeHtml(reason)}</span>`)
    .join('');

  const saveButton = $('bestSaveButton');
  saveButton.dataset.id = best.id;
  const saveLabel = $('bestSaveLabel');
  if (best.dead) {
    saveButton.disabled = true;
    if (saveLabel) saveLabel.textContent = '链接已失效';
  } else if (state.saved.has(best.id)) {
    saveButton.disabled = true;
    if (saveLabel) saveLabel.textContent = '已转存';
  } else {
    saveButton.disabled = false;
    if (saveLabel) saveLabel.textContent = '一键转存';
  }

  const copyButton = document.querySelector('#bestActions [data-action="copy"]');
  if (copyButton) copyButton.dataset.id = best.id;
  const openLink = $('bestOpenLink');
  openLink.href = best.url;
}

function resultCard(result) {
  const meta = [];
  for (const label of (result.sourceLabels || []).slice(0, 2)) {
    meta.push(`<span class="meta-chip accent">${escapeHtml(label)}</span>`);
  }
  if (result.size) meta.push(`<span class="meta-chip">${escapeHtml(formatSize(result.size))}</span>`);
  if (result.datetime) meta.push(`<span class="meta-chip">${escapeHtml(formatDate(result.datetime))}</span>`);
  if (result.verified?.ok) meta.push('<span class="meta-chip ok">有效</span>');
  if (result.dead) meta.push('<span class="meta-chip danger">失效</span>');
  if (result.passcode) meta.push(`<span class="meta-chip gold">码 ${escapeHtml(result.passcode)}</span>`);

  const reasons = (result.reasons || []).slice(0, 2)
    .map((reason) => `<span class="reason">${escapeHtml(reason)}</span>`)
    .join('');

  const saveLabel = result.dead ? '已失效' : state.saved.has(result.id) ? '已转存' : '转存';
  const saveDisabled = result.dead || state.saved.has(result.id);
  const copies = result.copies || [];

  return `
    <article class="result-card ${result.dead ? 'is-dead' : ''} ${state.saved.has(result.id) ? 'is-saved' : ''}" data-id="${escapeHtml(result.id)}">
      <div class="result-head">
        <span class="result-rank">#${result.rank}</span>
        <span class="result-score">${result.score}<small>分</small></span>
      </div>
      <h3 class="result-title">${escapeHtml(result.title)}</h3>
      ${result.description ? `<p class="result-desc">${escapeHtml(result.description)}</p>` : ''}
      <div class="result-meta">${meta.join('')}</div>
      ${reasons ? `<div class="reason-row">${reasons}</div>` : ''}
      <div class="result-actions">
        <button type="button" class="button primary" data-action="save" data-id="${escapeHtml(result.id)}" ${saveDisabled ? 'disabled' : ''}>${saveLabel}</button>
        <button type="button" class="button" data-action="copy" data-id="${escapeHtml(result.id)}">复制</button>
        <a class="button" href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer">打开</a>
        ${copies.length ? `<button type="button" class="button copy-count" data-action="toggle-copies">${copies.length} 个副本</button>` : ''}
      </div>
      ${copies.length ? `
        <div class="copies" hidden>
          ${copies.map((copy) => `
            <div class="copy-row">
              <span>${escapeHtml((copy.sources?.[0]?.source || '').split(':')[0] || '备用')}</span>
              <code>${escapeHtml(copy.url)}</code>
              <button type="button" class="button small" data-action="copy-copy" data-copy-id="${escapeHtml(copy.id)}" data-parent-id="${escapeHtml(result.id)}">复制</button>
            </div>`).join('')}
        </div>` : ''}
    </article>`;
}

function getVisibleResults() {
  let list = state.ranked.slice(1);
  if (!state.showDead) list = list.filter((result) => !result.dead);
  if (state.filter) {
    const needle = state.filter.toLowerCase();
    list = list.filter((result) => {
      const haystack = [result.title, result.description, ...(result.sourceLabels || [])].join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }
  if (state.sortMode === 'fresh') {
    list = [...list].sort((a, b) => (b.datetime || '').localeCompare(a.datetime || ''));
  } else if (state.sortMode === 'source') {
    list = [...list].sort((a, b) => (a.sourceLabels?.[0] || '').localeCompare(b.sourceLabels?.[0] || '', 'zh-CN'));
  }
  return list;
}

function renderResults() {
  const all = state.ranked;
  const section = $('resultsSection');
  const grid = $('resultsGrid');
  if (!section || !grid) return;
  const list = getVisibleResults();
  if (!all.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const deadCount = all.filter((result) => result.dead).length;
  $('resultsSummary').textContent = list.length
    ? `共 ${all.length} 条去重结果 · 当前显示 ${Math.min(list.length, state.displayLimit)} 条${deadCount ? ` · ${deadCount} 条失效已沉底` : ''}`
    : '没有符合当前筛选的结果';

  grid.innerHTML = list.slice(0, state.displayLimit).map(resultCard).join('');
  const loadMore = $('loadMoreButton');
  loadMore.hidden = list.length <= state.displayLimit;
}

function findResult(id) {
  for (const result of state.ranked) {
    if (result.id === id) return result;
    for (const copy of result.copies || []) {
      if (copy.id === id) return { ...copy, title: result.title, parentId: result.id };
    }
  }
  return null;
}

async function copyResult(id) {
  const result = findResult(id);
  if (!result) return;
  const ok = await copyText(buildCopy(result));
  toast(ok ? (result.passcode ? '链接和提取码已复制' : '链接已复制') : '复制失败，请手动选择链接', ok ? '' : 'error');
}

function markSaved(id) {
  state.saved.add(id);
  renderBest();
  renderResults();
}

function miniUrl(query = '') {
  const url = new URL('/mini', window.location.origin);
  if (query) url.searchParams.set('q', query);
  if (window.matchMedia('(display-mode: picture-in-picture)').matches) url.searchParams.set('pip', '1');
  return url.href;
}

function buildBookmarklet() {
  const base = `${window.location.origin}/mini`;
  return 'javascript:(function(){'
    + 'var t=(window.getSelection?window.getSelection().toString():"").replace(/\\s+/g," ").trim();'
    + 'if(!t){alert("请先在网页中选中文字");return;}'
    + `var u=${JSON.stringify(base)}+"?q="+encodeURIComponent(t.slice(0,80));`
    + 'var w=window.open(u,"quark-hunter-mini","popup=yes,width=440,height=720,left="+Math.max(0,(screen.width-440)/2)+",top="+Math.max(0,(screen.height-720)/2));'
    + 'if(!w){alert("请允许此站点弹窗，或复制文字到夸克猎手浮窗粘贴");}'
    + '})();';
}

function setupBookmarklet() {
  const link = $('bookmarkletLink');
  const code = $('bookmarkletCode');
  if (!link || !code) return;
  const bookmarklet = buildBookmarklet();
  link.href = bookmarklet;
  code.textContent = bookmarklet;
}

async function openMiniWindow(query = '') {
  const url = miniUrl(query);
  if ('documentPictureInPicture' in window && window.documentPictureInPicture?.requestWindow) {
    try {
      const pip = await window.documentPictureInPicture.requestWindow({
        width: 446,
        height: 716,
      });
      const doc = pip.document;
      doc.title = '夸克猎手';
      const style = doc.createElement('style');
      style.textContent = 'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#f5f5f7}iframe{display:block;width:100%;height:100%;border:0}';
      doc.head.appendChild(style);
      const frame = doc.createElement('iframe');
      frame.src = url;
      frame.title = '夸克猎手浮窗';
      frame.setAttribute('allow', 'clipboard-read; clipboard-write');
      doc.body.appendChild(frame);
      return;
    } catch (error) {
      // 浏览器拒绝 PiP 时继续走弹窗降级。
    }
  }
  const width = 446;
  const height = 716;
  const left = Math.max(0, Math.round((window.screen.width - width) / 2));
  const top = Math.max(0, Math.round((window.screen.height - height) / 2));
  const popup = window.open(
    url,
    'quark-hunter-mini',
    `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`,
  );
  if (!popup) toast('允许弹出窗口后，才能打开浮窗', 'error');
}

function openSettings(reason = '') {
  if (!state.config) {
    toast('配置还在加载，请稍等', 'error');
    return;
  }
  const config = state.config;
  const cookieInput = $('cookieInput');
  cookieInput.value = '';
  cookieInput.placeholder = config.hasCookie
    ? `已保存（${config.cookieHint || '…'}）。留空不修改；粘贴新 Cookie 可替换。`
    : '粘贴完整 Cookie，例如 __pus=...; __puus=...; b_user_id=...';
  state.clearCookie = false;

  $('saveDirInput').value = config.saveDir || 'QuarkHunter';
  $('filterAdsInput').checked = Boolean(config.filterAds);
  $('pansouBaseInput').value = config.pansouBase || '';
  $('verifyTopInput').value = String(config.verifyTop ?? 8);
  $('excludeWordsInput').value = (config.excludeWords || []).join(', ');
  $('cookieTestResult').textContent = '';
  $('cookieTestResult').className = 'test-result';
  if (reason === 'save') {
    $('cookieTestResult').textContent = '转存前需要先粘贴 Cookie 并保存';
    $('cookieTestResult').className = 'test-result error';
  }
  const clearButton = document.querySelector('[data-action="clear-cookie"]');
  if (clearButton) clearButton.hidden = !config.hasCookie;
  const status = $('cookieStatus');
  if (state.account?.nickname) {
    status.textContent = `已连接 · ${state.account.nickname}`;
    status.className = 'status-badge ok';
  } else if (config.hasCookie) {
    status.textContent = '已保存 · 未验证';
    status.className = 'status-badge';
  } else {
    status.textContent = '未配置';
    status.className = 'status-badge';
  }

  const toggles = $('engineToggles');
  toggles.innerHTML = state.engines.map((engine) => `
    <label class="engine-toggle">
      <input type="checkbox" name="engine" value="${escapeHtml(engine.id)}" ${engine.enabled !== false ? 'checked' : ''}>
      <span><strong>${escapeHtml(engine.shortName || engine.name)}</strong><small>${escapeHtml(engine.description || '')}</small></span>
    </label>`).join('');

  setupBookmarklet();
  const dialog = $('settingsDialog');
  if (!dialog.open) dialog.showModal();
  if (reason === 'bookmarklet') {
    setTimeout(() => $('bookmarkletLink')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
  }
}

async function testCookie() {
  const result = $('cookieTestResult');
  result.textContent = '正在验证…';
  result.className = 'test-result';
  const cookie = $('cookieInput').value.trim();
  try {
    const data = await api('/api/quark/test', {
      method: 'POST',
      body: cookie ? { cookie } : {},
      timeout: 30_000,
    });
    if (data.ok) {
      result.textContent = `连接成功：${data.account?.nickname || '夸克用户'}`;
      result.className = 'test-result ok';
      state.account = data.account;
      $('cookieStatus').textContent = `已连接 · ${data.account?.nickname || '夸克用户'}`;
      $('cookieStatus').className = 'status-badge ok';
      renderAccount();
    } else {
      result.textContent = data.message || 'Cookie 无效';
      result.className = 'test-result error';
    }
  } catch (error) {
    result.textContent = error.message;
    result.className = 'test-result error';
  }
}

async function saveSettings(event) {
  event.preventDefault();
  const button = $('saveSettingsButton');
  const checked = $$('input[name="engine"]:checked').map((input) => input.value);
  if (!checked.length) {
    toast('至少保留一个搜索源', 'error');
    return;
  }
  const patch = {
    saveDir: $('saveDirInput').value.trim() || 'QuarkHunter',
    filterAds: $('filterAdsInput').checked,
    pansouBase: $('pansouBaseInput').value.trim(),
    verifyTop: Number($('verifyTopInput').value),
    excludeWords: $('excludeWordsInput').value.split(/[,，]/).map((word) => word.trim()).filter(Boolean),
    engines: Object.fromEntries(state.engines.map((engine) => [engine.id, checked.includes(engine.id)])),
  };
  const cookie = $('cookieInput').value.trim();
  if (state.clearCookie) patch.cookie = '';
  else if (cookie) patch.cookie = cookie;

  button.disabled = true;
  button.textContent = '保存中…';
  try {
    const data = await api('/api/config', { method: 'POST', body: patch, timeout: 40_000 });
    state.config = data.config;
    state.account = data.account;
    renderAccount();
    await loadHealth();
    $('settingsDialog').close();
    toast('设置已保存', '');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = '保存设置';
  }
}

function openSaveDialog(title) {
  const dialog = $('saveDialog');
  dialog.classList.remove('is-done', 'is-error');
  $('saveDialogTitle').textContent = '正在转存…';
  $('saveDialogText').textContent = `正在把《${truncate(title, 50)}》保存到你的夸克网盘。`;
  $('saveResult').hidden = true;
  $('saveResult').innerHTML = '';
  $('saveOpenDrive').hidden = true;
  if (!dialog.open) dialog.showModal();
}

function finishSaveDialog({ ok, title, detail, result }) {
  const dialog = $('saveDialog');
  dialog.classList.toggle('is-done', ok);
  dialog.classList.toggle('is-error', !ok);
  $('saveDialogTitle').textContent = ok ? '转存完成' : '转存失败';
  $('saveDialogText').textContent = detail;
  if (result) {
    $('saveResult').hidden = false;
    $('saveResult').innerHTML = result;
  }
  if (ok) $('saveOpenDrive').hidden = false;
}

async function saveResult(id) {
  const result = findResult(id);
  if (!result) return;
  if (state.saved.has(result.id)) {
    toast('这条已经转存过了', 'gold');
    return;
  }
  if (result.dead) {
    toast('链接已失效，换一条副本试试', 'error');
    return;
  }
  if (!state.config?.hasCookie) {
    toast('先配置夸克 Cookie，才能一键转存', 'gold');
    openSettings('save');
    return;
  }
  openSaveDialog(result.title);
  try {
    const data = await api('/api/quark/save', {
      method: 'POST',
      body: {
        url: result.url,
        passcode: result.passcode || '',
        title: result.title,
      },
      timeout: 90_000,
    });
    markSaved(result.id);
    finishSaveDialog({
      ok: true,
      title: result.title,
      detail: '文件已进入你的夸克网盘。',
      result: `<strong>${escapeHtml(data.savePath || '')}</strong><br>${Number(data.fileCount || 0)} 个文件 · 任务 ${escapeHtml(data.taskId || '')}`,
    });
  } catch (error) {
    finishSaveDialog({
      ok: false,
      title: result.title,
      detail: error.message,
      result: '可以先复制链接，手动打开夸克分享页保存。',
    });
  }
}

function closeDialog(id) {
  const dialog = $(id);
  if (dialog?.open) dialog.close();
}

function onDocumentClick(event) {
  const queryButton = event.target.closest('[data-query]');
  if (queryButton) {
    const query = queryButton.dataset.query;
    if (query) performSearch(query);
    return;
  }

  const actionNode = event.target.closest('[data-action]');
  if (!actionNode) return;
  const action = actionNode.dataset.action;
  if (!action) return;

  if (action === 'toggle-copies') {
    event.preventDefault();
    const copies = actionNode.closest('.result-card')?.querySelector('.copies');
    if (copies) copies.hidden = !copies.hidden;
    return;
  }
  if (action === 'copy-copy') {
    event.preventDefault();
    const copy = findResult(actionNode.dataset.copyId);
    if (!copy) return;
    copyText(buildCopy({ ...copy, title: findResult(actionNode.dataset.parentId)?.title || copy.title })).then((ok) => {
      toast(ok ? '副本链接已复制' : '复制失败', ok ? '' : 'error');
    });
    return;
  }
  if (action === 'open') return;

  const id = actionNode.dataset.id;
  switch (action) {
    case 'open-settings':
      event.preventDefault();
      openSettings();
      break;
    case 'open-bookmarklet':
      event.preventDefault();
      openSettings('bookmarklet');
      break;
    case 'open-mini':
      event.preventDefault();
      openMiniWindow(state.query || '');
      break;
    case 'copy-bookmarklet':
      event.preventDefault();
      copyText(buildBookmarklet()).then((ok) => {
        toast(ok ? '书签代码已复制' : '复制失败，请手动选择代码', ok ? '' : 'error');
      });
      break;
    case 'close-settings':
      event.preventDefault();
      closeDialog('settingsDialog');
      break;
    case 'close-save':
      event.preventDefault();
      closeDialog('saveDialog');
      break;
    case 'toggle-theme':
      event.preventDefault();
      toggleTheme();
      break;
    case 'scroll-engines':
      event.preventDefault();
      $('engines')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      break;
    case 'focus-search':
      event.preventDefault();
      $('searchInput')?.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'test-cookie':
      event.preventDefault();
      testCookie();
      break;
    case 'clear-cookie': {
      event.preventDefault();
      state.clearCookie = true;
      $('cookieInput').value = '';
      $('cookieInput').placeholder = '保存后会清除已保存的 Cookie';
      $('cookieStatus').textContent = '待清除';
      $('cookieStatus').className = 'status-badge';
      $('cookieTestResult').textContent = '点击“保存设置”生效';
      $('cookieTestResult').className = 'test-result';
      break;
    }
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

function bindEvents() {
  $('searchForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    performSearch($('searchInput').value);
  });

  $('settingsForm')?.addEventListener('submit', saveSettings);
  $('cookieInput')?.addEventListener('input', () => {
    state.clearCookie = false;
  });
  $('resultFilter')?.addEventListener('input', (event) => {
    state.filter = event.target.value.trim();
    state.displayLimit = 20;
    renderResults();
  });
  $('sortSelect')?.addEventListener('change', (event) => {
    state.sortMode = event.target.value;
    renderResults();
  });
  $('showDead')?.addEventListener('change', (event) => {
    state.showDead = event.target.checked;
    state.displayLimit = 20;
    renderResults();
  });
  $('loadMoreButton')?.addEventListener('click', () => {
    state.displayLimit += 20;
    renderResults();
  });

  $('settingsDialog')?.addEventListener('click', (event) => {
    if (event.target === $('settingsDialog')) closeDialog('settingsDialog');
  });
  $('saveDialog')?.addEventListener('click', (event) => {
    if (event.target === $('saveDialog')) closeDialog('saveDialog');
  });

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      $('searchInput')?.focus();
    }
    if (event.key === 'Escape') {
      if ($('saveDialog')?.open) $('saveDialog').close();
      else if ($('settingsDialog')?.open) $('settingsDialog').close();
    }
  });
}

async function init() {
  try {
    setTheme(localStorage.getItem(STORAGE.theme) || 'light');
  } catch {
    setTheme('light');
  }
  bindEvents();
  renderRecent();
  const searchButton = $('searchButton');
  if (searchButton) searchButton.disabled = true;

  const results = await Promise.allSettled([loadHealth(), loadConfig()]);
  if (results.every((result) => result.status === 'rejected')) {
    state.engines = ENGINE_FALLBACK.map((engine) => ({ ...engine }));
    renderEngines();
    toast('无法连接本地服务，请确认启动窗口还在运行', 'error');
    if (searchButton) searchButton.disabled = false;
    return;
  }
  if (searchButton) searchButton.disabled = false;
  loadAccount();

  const params = new URLSearchParams(window.location.search);
  const query = params.get('q');
  if (query) {
    $('searchInput').value = query;
    performSearch(query);
  }
  if (params.get('settings') === '1') openSettings();
}

init();
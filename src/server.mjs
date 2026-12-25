import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import {
  PROJECT_ROOT,
  PUBLIC_DIR,
  loadConfig,
  publicConfig,
  updateConfig,
  validateCookie,
} from './config.mjs';
import { ENGINE_LIST, ENGINES, searchEngine } from './engines/index.mjs';
import { buildQueryVariants } from './query.mjs';
import { QuarkClient, QuarkError, friendlyQuarkError } from './quark.mjs';
import { rankResults } from './rank.mjs';
import {
  HttpError,
  mapLimit,
  parseQuarkShare,
  safeError,
  sanitizeFolderName,
} from './util.mjs';

const VERSION = '1.6.0';
const MAX_BODY = 1.5 * 1024 * 1024;
const SEARCH_CACHE_TTL = 5 * 60_000;
const VERIFY_CACHE_TTL = 10 * 60_000;
const ACCOUNT_CACHE_TTL = 60_000;
const ENGINE_TIMEOUTS = {
  melost: 15_000,
  meitizy: 16_000,
  yunso: 12_000,
  ikantv: 10_000,
  haitunsou: 10_000,
  kkv: 14_000,
  quarkres: 14_000,
  amu: 10_000,
  panshare: 24_000,
  panxiaozi: 11_000,
  pansou: 18_000,
  qlf: 16_000,
  xbkjz: 30_000,
  gugeso: 18_000,
  haisou: 9_000,
};
const ENGINE_REQUEST_TIMEOUTS = {
  melost: 10_000,
  meitizy: 7_000,
  yunso: 8_000,
  ikantv: 8_000,
  haitunsou: 8_000,
  kkv: 7_000,
  quarkres: 9_000,
  amu: 8_000,
  panshare: 14_000,
  panxiaozi: 8_000,
  pansou: 14_000,
  qlf: 12_000,
  xbkjz: 26_000,
  gugeso: 14_000,
  haisou: 9_000,
};

function withTimeout(promise, ms, label = '搜索超时') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}（${Math.round(ms / 1000)} 秒）`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SEARCH_CACHE = new Map();
const VERIFY_CACHE = new Map();
const ENGINE_HEALTH = new Map(
  ENGINE_LIST.map((engine) => [
    engine.id,
    { status: 'idle', latency: 0, lastError: '', lastOk: 0, count: 0 },
  ]),
);
let accountCache = { cookieHash: '', at: 0, info: null };

function jsonResponse(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function errorResponse(res, status, message, code = '') {
  jsonResponse(res, status, { error: { message, code } });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError('请求体过大', { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('body must be an object');
        }
        resolve(parsed);
      } catch {
        reject(new HttpError('请求体不是合法 JSON', { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function cookieHash(cookie = '') {
  return crypto.createHash('sha1').update(String(cookie)).digest('hex');
}

function cacheGet(cache, key, ttl) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > ttl) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(cache, key, value, max = 300) {
  if (cache.size >= max) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value });
}

function validateQuery(value) {
  const query = String(value || '').trim();
  if (!query) throw new HttpError('请输入搜索关键词', { status: 400 });
  if (query.length > 80) throw new HttpError('关键词太长（最多 80 个字符）', { status: 400 });
  return query;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const expected = new URL(`http://${req.headers.host}`);
    return new URL(origin).host === expected.host;
  } catch {
    return false;
  }
}

function createRateLimiter({ windowMs, max }) {
  const buckets = new Map();
  return (req) => {
    const ip = req.socket.remoteAddress || 'local';
    const now = Date.now();
    const bucket = buckets.get(ip);
    if (!bucket || now - bucket.start > windowMs) {
      buckets.set(ip, { start: now, count: 1 });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= max;
  };
}

const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 180 });
const saveLimiter = createRateLimiter({ windowMs: 60_000, max: 12 });

async function serveStatic(req, res, pathname) {
  let cleanPath = decodeURIComponent(pathname);
  if (cleanPath === '/' || cleanPath === '') cleanPath = '/index.html';
  if (cleanPath === '/mini' || cleanPath === '/mini/') cleanPath = '/mini.html';
  if (cleanPath === '/widget' || cleanPath === '/widget/') cleanPath = '/widget.html';
  const filePath = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    errorResponse(res, 403, '禁止访问');
    return;
  }
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('not a file');
    const data = await fsp.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'content-length': data.length,
      'cache-control': 'no-store',
    });
    res.end(data);
  } catch {
    if (pathname !== '/' && !path.extname(pathname)) {
      return serveStatic(req, res, '/index.html');
    }
    errorResponse(res, 404, '页面不存在');
  }
}

async function getAccountForCookie(cookie, { force = false } = {}) {
  if (!cookie) return null;
  const hash = cookieHash(cookie);
  if (!force && accountCache.cookieHash === hash && Date.now() - accountCache.at < ACCOUNT_CACHE_TTL) {
    return accountCache.info;
  }
  const client = new QuarkClient(cookie);
  const info = await client.getAccount();
  accountCache = { cookieHash: hash, at: Date.now(), info };
  return info;
}

async function handleApi(req, res, pathname, url) {
  if (req.method === 'GET' && pathname === '/api/health') {
    const config = loadConfig();
    const engines = ENGINE_LIST.map((engine) => {
      const health = ENGINE_HEALTH.get(engine.id) || {};
      return {
        id: engine.id,
        name: engine.name,
        shortName: engine.shortName,
        description: engine.description,
        home: engine.home,
        color: engine.color,
        categories: Array.isArray(engine.categories) ? engine.categories : [],
        enabled: config.engines[engine.id] !== false,
        status: config.engines[engine.id] === false ? 'disabled' : health.status,
        latency: health.latency || 0,
        lastError: health.lastError || '',
        count: health.count || 0,
      };
    });
    jsonResponse(res, 200, {
      ok: true,
      version: VERSION,
      node: process.version,
      engines,
      hasCookie: Boolean(config.cookie),
      saveDir: config.saveDir,
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/config') {
    const config = loadConfig();
    const account = config.cookie && accountCache.cookieHash === cookieHash(config.cookie)
      ? accountCache.info
      : null;
    jsonResponse(res, 200, { config: publicConfig(config), account });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/config') {
    if (!sameOrigin(req)) return errorResponse(res, 403, '拒绝跨站请求');
    const body = await readJson(req);
    const patch = {};
    if (Object.hasOwn(body, 'cookie')) {
      const raw = String(body.cookie || '');
      if (raw.trim()) {
        const check = validateCookie(raw);
        if (!check.ok) return errorResponse(res, 400, check.message);
        try {
          const info = await new QuarkClient(check.cookie).getAccount();
          patch.cookie = check.cookie;
          accountCache = { cookieHash: cookieHash(check.cookie), at: Date.now(), info };
        } catch (error) {
          return errorResponse(res, 400, `Cookie 校验失败：${friendlyQuarkError(error)}`);
        }
      } else {
        patch.cookie = '';
        accountCache = { cookieHash: '', at: 0, info: null };
      }
    }
    for (const key of ['saveDir', 'verifyTop', 'filterAds', 'pansouBase', 'engines', 'excludeWords', 'includeWords']) {
      if (Object.hasOwn(body, key)) patch[key] = body[key];
    }
    const saved = await updateConfig(patch);
    jsonResponse(res, 200, {
      config: publicConfig(saved),
      account: patch.cookie ? accountCache.info : null,
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/quark/test') {
    if (!sameOrigin(req)) return errorResponse(res, 403, '拒绝跨站请求');
    const body = await readJson(req);
    const raw = String(body.cookie || '').trim();
    const config = loadConfig();
    const cookie = raw || config.cookie;
    if (!cookie) return errorResponse(res, 400, '还没有配置 Cookie');
    const check = validateCookie(cookie);
    if (!check.ok) return errorResponse(res, 400, check.message);
    try {
      const info = await getAccountForCookie(check.cookie, { force: true });
      jsonResponse(res, 200, { ok: true, account: info });
    } catch (error) {
      jsonResponse(res, 200, { ok: false, message: friendlyQuarkError(error) });
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/api/quark/me') {
    const config = loadConfig();
    if (!config.cookie) return errorResponse(res, 401, '还没有配置 Cookie');
    try {
      const info = await getAccountForCookie(config.cookie, { force: true });
      jsonResponse(res, 200, { ok: true, account: info });
    } catch (error) {
      errorResponse(res, 401, friendlyQuarkError(error));
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/api/search') {
    if (!sameOrigin(req)) return errorResponse(res, 403, '拒绝跨站请求');
    const config = loadConfig();
    const body = await readJson(req);
    const query = validateQuery(body.q);
    const engineId = String(body.engine || '').trim();
    if (!ENGINES[engineId]) return errorResponse(res, 400, '未知搜索引擎');
    if (config.engines[engineId] === false) return errorResponse(res, 403, '该搜索源已关闭');

    const cacheKey = `${engineId}:${query}`;
    const cached = cacheGet(SEARCH_CACHE, cacheKey, SEARCH_CACHE_TTL);
    if (cached) {
      jsonResponse(res, 200, { ...cached, cached: true });
      return;
    }

    const health = ENGINE_HEALTH.get(engineId);
    health.status = 'running';
    health.lastError = '';
    const started = Date.now();
    try {
      const variants = buildQueryVariants(query);
      const orderedVariants = engineId === 'pansou' && variants.length > 1
        ? [variants[variants.length - 1], ...variants.slice(0, -1)]
        : variants;
      const oneShotEngines = new Set(['haisou', 'xbkjz', 'gugeso']);
      const maxAttempts = oneShotEngines.has(engineId) ? 1 : Math.min(2, orderedVariants.length);
      let payload = null;
      let queryUsed = orderedVariants[0] || query;
      let lastError = null;

      for (let index = 0; index < maxAttempts; index += 1) {
        const variant = orderedVariants[index];
        try {
          const attempt = await withTimeout(
            searchEngine(engineId, {
              q: variant,
              config,
              timeout: ENGINE_REQUEST_TIMEOUTS[engineId] || 10_000,
            }),
            ENGINE_TIMEOUTS[engineId] || 15_000,
            `${engineId} 搜索超时`,
          );
          payload = attempt;
          queryUsed = variant;
          if (attempt.results.length) break;
        } catch (error) {
          // 超时 / 429 通常不是关键词问题，换词重试只会更慢；直接结束。
          lastError = error;
          break;
        }
      }

      if (!payload) throw lastError || new Error('搜索源没有返回');
      const result = {
        ok: true,
        engine: engineId,
        results: payload.results,
        meta: { ...payload.meta, queryUsed },
        elapsed: Date.now() - started,
      };
      if (payload.results.length) cacheSet(SEARCH_CACHE, cacheKey, result);
      health.status = 'ok';
      health.latency = result.elapsed;
      health.lastOk = Date.now();
      health.count = payload.results.length;
      jsonResponse(res, 200, result);
    } catch (error) {
      health.status = 'error';
      health.lastError = safeError(error);
      health.latency = 0;
      health.count = 0;
      errorResponse(res, 502, safeError(error, '搜索源暂时不可用'), 'ENGINE_FAILED');
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/api/rank') {
    if (!sameOrigin(req)) return errorResponse(res, 403, '拒绝跨站请求');
    const body = await readJson(req);
    const query = validateQuery(body.q);
    const items = Array.isArray(body.results) ? body.results.slice(0, 1500) : [];
    const ranked = rankResults(items, query, { limit: Math.max(1, Math.min(300, Number(body.limit) || 240)) });
    jsonResponse(res, 200, { ok: true, ...ranked });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/verify') {
    if (!sameOrigin(req)) return errorResponse(res, 403, '拒绝跨站请求');
    const body = await readJson(req);
    const items = Array.isArray(body.items) ? body.items.slice(0, 12) : [];
    if (!items.length) return jsonResponse(res, 200, { ok: true, results: [] });
    const client = new QuarkClient('');
    const results = await mapLimit(items, 3, async (item) => {
      const share = parseQuarkShare(item.url || '');
      if (!share) return { url: item.url || '', ok: false, state: 'invalid', message: '链接格式不对' };
      const code = String(item.passcode || share.passcode || '').replace(/[^0-9A-Za-z]/g, '');
      const key = `${share.pwdId}:${code}`;
      const cached = cacheGet(VERIFY_CACHE, key, VERIFY_CACHE_TTL);
      if (cached) return { ...cached, cached: true };
      const result = await client.verifyShare(share, { passcode: code });
      const payload = { url: share.url, passcode: code, ...result };
      if (result.state !== 'error') cacheSet(VERIFY_CACHE, key, payload, 400);
      return payload;
    });
    jsonResponse(res, 200, {
      ok: true,
      results: results.map((item) => (item?.error ? { ok: false, state: 'error', message: safeError(item.error) } : item)),
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/quark/save') {
    if (!sameOrigin(req)) return errorResponse(res, 403, '拒绝跨站请求');
    if (!saveLimiter(req)) return errorResponse(res, 429, '转存操作太频繁，请稍后再试');
    const config = loadConfig();
    if (!config.cookie) return errorResponse(res, 401, '请先在设置里配置夸克 Cookie');
    const body = await readJson(req);
    const share = parseQuarkShare(body.url || '');
    if (!share) return errorResponse(res, 400, '不是有效的夸克分享链接');
    const title = sanitizeFolderName(body.title || '');
    try {
      const client = new QuarkClient(config.cookie);
      const result = await client.saveShare({
        url: share.url,
        passcode: String(body.passcode || share.passcode || ''),
        saveDir: config.saveDir,
        title,
        filterAds: config.filterAds,
      });
      jsonResponse(res, 200, {
        ok: true,
        ...result,
        folderUrl: 'https://pan.quark.cn/list#/list/all',
      });
    } catch (error) {
      const status = error instanceof QuarkError && error.status === 401 ? 401 : 502;
      errorResponse(res, status, friendlyQuarkError(error), 'QUARK_SAVE_FAILED');
    }
    return;
  }

  errorResponse(res, 404, '接口不存在');
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader(
      'content-security-policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
    );

    let url;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      errorResponse(res, 400, '请求地址不合法');
      return;
    }

    try {
      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'OPTIONS') {
          res.writeHead(204, { allow: 'GET, POST, OPTIONS' });
          res.end();
          return;
        }
        if (!apiLimiter(req)) {
          errorResponse(res, 429, '请求太频繁，请稍后再试');
          return;
        }
        await handleApi(req, res, url.pathname, url);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await serveStatic(req, res, url.pathname);
      } else {
        errorResponse(res, 405, '方法不允许');
      }
    } catch (error) {
      const status = error instanceof HttpError ? (error.status || 500) : 500;
      const message = status >= 500 ? safeError(error, '服务器开小差了') : error.message;
      if (status >= 500) console.error('[error]', req.method, url.pathname, message);
      if (!res.headersSent) errorResponse(res, status, message);
      else res.end();
    } finally {
      if (process.env.DSH_LOG_REQUESTS === '1') {
        console.log(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
      }
    }
  });
}

function openBrowser(target) {
  const platform = process.platform;
  const command = platform === 'win32' ? 'cmd' : platform === 'darwin' ? 'open' : 'xdg-open';
  const args = platform === 'win32' ? ['/c', 'start', '', target] : [target];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // 忽略打开浏览器失败。
  }
}

async function listenWithFallback(server, host, startPort) {
  for (let port = startPort; port < startPort + 20; port += 1) {
    const ok = await new Promise((resolve) => {
      const onError = (error) => {
        server.off('listening', onListening);
        if (error.code === 'EADDRINUSE') resolve(false);
        else throw error;
      };
      const onListening = () => {
        server.off('error', onError);
        resolve(true);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, host);
    });
    if (ok) return port;
  }
  throw new Error('找不到可用端口');
}

async function main() {
  const server = createAppServer();
  const host = process.env.HOST || '127.0.0.1';
  const startPort = Number(process.env.PORT || 3232);
  const port = await listenWithFallback(server, host, startPort);
  const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  const target = `http://${displayHost}:${port}`;
  console.log(`\n  夸克猎手 Quark Hunter v${VERSION}`);
  console.log(`  ${target}`);
  console.log(`  数据目录：${path.join(PROJECT_ROOT, 'data')}`);
  if (host === '0.0.0.0') console.log('  注意：当前监听 0.0.0.0，局域网内其他设备可访问。');
  console.log('  按 Ctrl+C 停止。\n');
  if (!process.argv.includes('--no-open') && process.env.NO_OPEN !== '1') openBrowser(target);
  for (const engine of ENGINE_LIST) {
    if (typeof engine.warmup === 'function') {
      Promise.resolve().then(() => engine.warmup()).catch(() => {});
    }
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((error) => {
    console.error('启动失败：', error);
    process.exitCode = 1;
  });
}

export { VERSION };
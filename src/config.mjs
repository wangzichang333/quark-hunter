import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeFolderName } from './util.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const PROJECT_ROOT = ROOT;
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const DATA_DIR = process.env.QUARK_HUNTER_DATA
  ? path.resolve(process.env.QUARK_HUNTER_DATA)
  : path.join(ROOT, 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');

export const DEFAULT_CONFIG = Object.freeze({
  cookie: '',
  saveDir: 'QuarkHunter',
  verifyTop: 8,
  filterAds: true,
  pansouBase: 'https://so.252035.xyz',
  engines: {
    melost: true,
    meitizy: true,
    yunso: true,
    ikantv: true,
    haitunsou: true,
    kkv: true,
    quarkres: true,
    amu: true,
    panshare: true,
    panxiaozi: true,
    pansou: true,
    qlf: true,
    xbkjz: true,
    gugeso: true,
    haisou: true,
  },
  excludeWords: ['预告', '花絮', '枪版', 'CAM', '扫码', '公众号', '加微信'],
  includeWords: [],
});

function plainClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function mergeConfig(raw = {}) {
  const base = plainClone(DEFAULT_CONFIG);
  if (!raw || typeof raw !== 'object') return base;
  if (typeof raw.cookie === 'string') base.cookie = sanitizeCookie(raw.cookie);
  if (typeof raw.saveDir === 'string') base.saveDir = sanitizeSaveDir(raw.saveDir);
  if (Number.isFinite(Number(raw.verifyTop))) {
    base.verifyTop = Math.max(0, Math.min(12, Math.round(Number(raw.verifyTop))));
  }
  if (typeof raw.filterAds === 'boolean') base.filterAds = raw.filterAds;
  if (typeof raw.pansouBase === 'string') base.pansouBase = sanitizeBase(raw.pansouBase);
  if (raw.engines && typeof raw.engines === 'object') {
    for (const key of Object.keys(base.engines)) {
      if (typeof raw.engines[key] === 'boolean') base.engines[key] = raw.engines[key];
    }
  }
  if (Array.isArray(raw.excludeWords)) base.excludeWords = sanitizeWords(raw.excludeWords);
  if (Array.isArray(raw.includeWords)) base.includeWords = sanitizeWords(raw.includeWords);
  return base;
}

function sanitizeCookie(value = '') {
  return String(value)
    .replace(/^\s*cookie\s*:\s*/i, '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 12_000);
}

function sanitizeSaveDir(value = '') {
  const parts = String(value)
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part && part !== '.' && part !== '..')
    .map((part) => sanitizeFolderName(part))
    .filter(Boolean)
    .slice(0, 4);
  return parts.join('/') || DEFAULT_CONFIG.saveDir;
}

function sanitizeBase(value = '') {
  const fallback = DEFAULT_CONFIG.pansouBase;
  try {
    const url = new URL(String(value).trim());
    if (!/^https?:$/.test(url.protocol)) return fallback;
    return url.href.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

function sanitizeWords(words = []) {
  return [...new Set(
    words
      .map((word) => String(word || '').trim())
      .filter(Boolean)
      .map((word) => word.slice(0, 24)),
  )].slice(0, 30);
}

export function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function loadConfig() {
  ensureDataDir();
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    return mergeConfig(raw);
  } catch {
    return plainClone(DEFAULT_CONFIG);
  }
}

export async function saveConfig(config) {
  ensureDataDir();
  const normalized = mergeConfig(config);
  const tmp = `${CONFIG_PATH}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(normalized, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fsp.rename(tmp, CONFIG_PATH);
  return normalized;
}

export async function updateConfig(patch = {}) {
  const current = loadConfig();
  return saveConfig({ ...current, ...patch });
}

export function publicConfig(config = loadConfig()) {
  return {
    hasCookie: Boolean(config.cookie),
    cookieHint: config.cookie ? `…${config.cookie.slice(-4)}` : '',
    saveDir: config.saveDir,
    verifyTop: config.verifyTop,
    filterAds: config.filterAds,
    pansouBase: config.pansouBase,
    engines: config.engines,
    excludeWords: config.excludeWords,
    includeWords: config.includeWords,
  };
}

export function validateCookie(cookie = '') {
  const value = sanitizeCookie(cookie);
  if (!value) return { ok: false, message: 'Cookie 为空' };
  if (value.length < 8) return { ok: false, message: 'Cookie 太短，请复制完整的请求头 Cookie' };
  if (!/[=;]/.test(value)) return { ok: false, message: 'Cookie 格式不对，应包含 key=value' };
  return { ok: true, cookie: value };
}

export { CONFIG_PATH, sanitizeCookie, sanitizeSaveDir, sanitizeBase, sanitizeWords };
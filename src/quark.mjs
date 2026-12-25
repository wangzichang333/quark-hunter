import {
  USER_AGENT,
  HttpError,
  normalizePasscode,
  parseQuarkShare,
  sanitizeFolderName,
  sleep,
} from './util.mjs';

const CLOUD_BASE = 'https://drive-pc.quark.cn/1/clouddrive';
const ACCOUNT_URL = 'https://pan.quark.cn/account/info?fr=pc&platform=pc';
const DEFAULT_QUERY = { pr: 'ucpro', fr: 'pc', uc_param_str: '' };

export class QuarkError extends Error {
  constructor(message, { code = 0, status = 0, detail = '' } = {}) {
    super(message);
    this.name = 'QuarkError';
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

function quarkHeaders(cookie = '') {
  const headers = {
    'user-agent': USER_AGENT,
    accept: 'application/json, text/plain, */*',
    'accept-language': 'zh-CN,zh;q=0.9',
    origin: 'https://pan.quark.cn',
    referer: 'https://pan.quark.cn/',
  };
  if (cookie) headers.cookie = cookie;
  return headers;
}

function buildUrl(path, query = {}) {
  const url = new URL(CLOUD_BASE + path);
  for (const [key, value] of Object.entries({ ...DEFAULT_QUERY, ...query })) {
    if (value === undefined || value === null) continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

function decodeCloudResponse(text, status, url) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new QuarkError('夸克接口返回异常（非 JSON）', {
      status,
      detail: text.slice(0, 160),
    });
  }
  const rawCode = data?.code;
  const code = rawCode === undefined || rawCode === null ? 0 : rawCode;
  const apiStatus = Number(data?.status ?? status);
  const codeFailed = rawCode !== undefined && rawCode !== null && rawCode !== 0 && rawCode !== 'OK';
  if (!status || status >= 400 || apiStatus >= 400 || codeFailed) {
    throw new QuarkError(data?.message || `夸克接口错误（${rawCode ?? status}）`, {
      code: Number.isFinite(Number(code)) ? Number(code) : 0,
      status: apiStatus || status,
      detail: String(url),
    });
  }
  return data;
}

async function cloudRequest(path, { method = 'GET', query = {}, body, cookie = '', timeout = 20_000 } = {}) {
  const url = buildUrl(path, query);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = {
    ...quarkHeaders(cookie),
    ...(body !== undefined ? { 'content-type': 'application/json;charset=UTF-8' } : {}),
  };
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    return decodeCloudResponse(text, response.status, url);
  } catch (error) {
    if (error instanceof QuarkError) throw error;
    if (error?.name === 'AbortError') {
      throw new QuarkError(`夸克接口超时（${Math.round(timeout / 1000)} 秒）`);
    }
    throw new QuarkError(error?.message || '连接夸克失败');
  } finally {
    clearTimeout(timer);
  }
}

export class QuarkClient {
  constructor(cookie = '') {
    this.cookie = String(cookie || '').trim();
  }

  async getAccount() {
    if (!this.cookie) throw new QuarkError('未配置夸克 Cookie', { status: 401 });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(ACCOUNT_URL, {
        headers: quarkHeaders(this.cookie),
        signal: controller.signal,
      });
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new QuarkError('账号接口返回异常', { status: response.status });
      }
      const info = data?.data || {};
      if (!info.nickname && !info.member_type && !info.phone) {
        throw new QuarkError('Cookie 已失效或未登录，请重新从夸克网页复制', {
          status: 401,
          code: data?.code,
        });
      }
      return {
        nickname: String(info.nickname || info.nick_name || '夸克用户'),
        memberType: String(info.member_type || ''),
        avatar: String(info.avatar_url || ''),
        phone: String(info.phone || info.mobile || ''),
      };
    } catch (error) {
      if (error instanceof QuarkError) throw error;
      if (error?.name === 'AbortError') throw new QuarkError('账号校验超时，请检查网络');
      throw new QuarkError(error?.message || '账号校验失败');
    } finally {
      clearTimeout(timer);
    }
  }

  async getShareToken(pwdId, passcode = '') {
    const data = await cloudRequest('/share/sharepage/token', {
      method: 'POST',
      body: { pwd_id: pwdId, passcode: normalizePasscode(passcode) || '' },
    });
    const info = data.data || {};
    if (!info.stoken) throw new QuarkError('未能获取分享令牌，链接可能需要提取码');
    return {
      stoken: info.stoken,
      title: String(info.title || ''),
      author: String(info.author?.nick_name || ''),
      expiredAt: Number(info.expired_at || 0),
      shareType: Number(info.share_type || 0),
      urlType: Number(info.url_type || 0),
    };
  }

  async getShareDetail(pwdId, stoken, pdirFid = '0', { fetchShare = true } = {}) {
    const all = [];
    let share = null;
    let page = 1;
    let total = 1;
    while (page <= 4) {
      const data = await cloudRequest('/share/sharepage/detail', {
        query: {
          pwd_id: pwdId,
          stoken,
          pdir_fid: pdirFid,
          force: 0,
          _page: page,
          _size: 100,
          _fetch_banner: 0,
          _fetch_share: fetchShare ? 1 : 0,
          _fetch_total: 1,
          _sort: 'file_type:asc,updated_at:desc',
          ver: 2,
          fetch_share_full_path: 0,
        },
      });
      const payload = data.data || {};
      if (!share) share = payload.share || payload.share_info || null;
      const list = Array.isArray(payload.list) ? payload.list : [];
      all.push(...list);
      total = Number(data.metadata?._total ?? payload._total ?? all.length);
      if (!list.length || all.length >= total) break;
      page += 1;
    }
    return { share: share || {}, list: all, total };
  }

  async verifyShare(input, { passcode = '' } = {}) {
    const share = typeof input === 'string' ? parseQuarkShare(input) : input;
    if (!share) return { ok: false, state: 'invalid', message: '不是有效的夸克分享链接' };
    const code = normalizePasscode(passcode || share.passcode || '');
    try {
      const token = await this.getShareToken(share.pwdId, code);
      if (token.expiredAt && token.expiredAt < Date.now()) {
        return { ok: false, state: 'expired', message: '分享已过期', title: token.title };
      }
      const detail = await this.getShareDetail(share.pwdId, token.stoken, '0', { fetchShare: true });
      const info = detail.share || {};
      const title = String(info.title || token.title || '').trim();
      const size = Number(info.size || 0);
      const fileCount = Number(info.all_file_num ?? info.file_num ?? detail.list.length);
      const firstFile = info.first_file || detail.list[0] || {};
      return {
        ok: true,
        state: 'ok',
        title,
        size,
        fileCount,
        author: token.author,
        expiredAt: token.expiredAt,
        updatedAt: Number(info.updated_at || 0),
        firstFileName: String(firstFile.file_name || ''),
        files: detail.list.slice(0, 8).map((file) => ({
          name: String(file.file_name || ''),
          dir: Boolean(file.dir),
          size: Number(file.size || 0),
        })),
      };
    } catch (error) {
      if (error instanceof QuarkError) {
        const expired = [41004, 41006, 41008, 41010].includes(error.code);
        const needsCode = /提取码|密码/.test(error.message);
        return {
          ok: false,
          state: needsCode ? 'locked' : expired ? 'expired' : 'error',
          message: error.message,
          code: error.code,
        };
      }
      return { ok: false, state: 'error', message: error?.message || '校验失败' };
    }
  }

  async listFolder(pdirFid = '0') {
    const data = await cloudRequest('/file/sort', {
      query: {
        pdir_fid: pdirFid,
        _page: 1,
        _size: 200,
        _fetch_total: 1,
        _fetch_sub_dirs: 0,
        _sort: 'file_type:asc,updated_at:desc',
        _fetch_full_path: 0,
        fetch_all_file: 1,
        fetch_risk_file_name: 1,
      },
    });
    return Array.isArray(data.data?.list) ? data.data.list : [];
  }

  async getFids(paths = []) {
    if (!paths.length) return [];
    const data = await cloudRequest('/file/info/path_list', {
      method: 'POST',
      body: { file_path: paths.slice(0, 50), namespace: '0' },
    });
    return Array.isArray(data.data) ? data.data : [];
  }

  async mkdirPath(dirPath) {
    const data = await cloudRequest('/file', {
      method: 'POST',
      body: {
        pdir_fid: '0',
        file_name: '',
        dir_path: dirPath,
        dir_init_lock: false,
      },
    });
    return data.data || {};
  }

  async createFolder(pdirFid, name) {
    const data = await cloudRequest('/file', {
      method: 'POST',
      body: {
        pdir_fid: pdirFid,
        file_name: name,
        dir_path: '',
        dir_init_lock: false,
      },
    });
    return data.data || {};
  }

  async ensureBaseFolder(saveDir = 'QuarkHunter') {
    const pathName = `/${String(saveDir || '').replace(/^\/+|\/+$/g, '') || 'QuarkHunter'}`;
    const existing = await this.getFids([pathName]);
    if (existing[0]?.fid) return { fid: existing[0].fid, path: pathName };
    try {
      const created = await this.mkdirPath(pathName);
      if (created.fid) return { fid: created.fid, path: pathName };
    } catch {
      // 目录可能已被并发创建，下面再查一次。
    }
    const retry = await this.getFids([pathName]);
    if (retry[0]?.fid) return { fid: retry[0].fid, path: pathName };
    throw new QuarkError('创建保存目录失败，请检查 Cookie 权限');
  }

  async ensureChildFolder(parentFid, folderName) {
    const name = sanitizeFolderName(folderName);
    const list = await this.listFolder(parentFid);
    const found = list.find((item) => item.file_name === name && item.dir);
    if (found?.fid) return { fid: found.fid, name, existed: true };
    const conflict = list.find((item) => item.file_name === name && !item.dir);
    const finalName = conflict ? `${name} (2)`.slice(0, 60) : name;
    const created = await this.createFolder(parentFid, finalName);
    if (!created.fid) throw new QuarkError('创建资源文件夹失败');
    return { fid: created.fid, name: finalName, existed: false };
  }

  async saveShare({ url, passcode = '', saveDir = 'QuarkHunter', title = '', filterAds = true }) {
    if (!this.cookie) throw new QuarkError('请先在设置里填入夸克 Cookie', { status: 401 });
    const share = parseQuarkShare(url);
    if (!share) throw new QuarkError('不是有效的夸克分享链接');
    const token = await this.getShareToken(share.pwdId, passcode || share.passcode || '');
    const detail = await this.getShareDetail(share.pwdId, token.stoken, '0', { fetchShare: true });
    let files = detail.list;
    if (!files.length) throw new QuarkError('分享内容为空');

    if (filterAds && files.length > 1) {
      const adPattern = /(扫码|公众号|加微信|防失联|全网资源|小程序|点击领取|免费领取|最新地址|发布页)/i;
      const filtered = files.filter((file) => !adPattern.test(String(file.file_name || '')));
      if (filtered.length) files = filtered;
    }

    const base = await this.ensureBaseFolder(saveDir);
    const resourceName = sanitizeFolderName(title || token.title || `资源-${share.pwdId}`);
    const folder = await this.ensureChildFolder(base.fid, resourceName);
    const fids = files.filter((file) => file.fid && file.share_fid_token).slice(0, 100);
    if (!fids.length) throw new QuarkError('分享里没有可转存的文件');
    const data = await cloudRequest('/share/sharepage/save', {
      method: 'POST',
      query: {
        app: 'clouddrive',
        __dt: Math.floor((1 + Math.random() * 4) * 60_000),
        __t: Math.floor(Date.now() / 1000),
      },
      body: {
        fid_list: fids.map((file) => file.fid),
        fid_token_list: fids.map((file) => file.share_fid_token),
        to_pdir_fid: folder.fid,
        pwd_id: share.pwdId,
        stoken: token.stoken,
        pdir_fid: '0',
        scene: 'link',
      },
    });
    const taskId = String(data.data?.task_id || '');
    if (!taskId) throw new QuarkError('转存任务创建失败');
    const task = await this.waitTask(taskId);
    return {
      ok: true,
      taskId,
      taskStatus: task.status,
      savePath: `${base.path}/${folder.name}`,
      fileCount: fids.length,
      title: resourceName,
    };
  }

  async waitTask(taskId, { timeout = 35_000, interval = 650 } = {}) {
    const started = Date.now();
    let retryIndex = 0;
    while (Date.now() - started < timeout) {
      const data = await cloudRequest('/task', {
        query: {
          task_id: taskId,
          retry_index: retryIndex,
          __dt: Math.floor((1 + Math.random() * 4) * 60_000),
          __t: Math.floor(Date.now() / 1000),
        },
      });
      const task = data.data || {};
      const status = Number(task.status);
      if (status === 2) return { status, title: task.task_title || '' };
      if (status === 3 || status === 4 || status === -1) {
        throw new QuarkError(task.task_title ? `转存失败：${task.task_title}` : '转存任务失败');
      }
      retryIndex += 1;
      await sleep(interval);
    }
    throw new QuarkError('转存任务超时，请稍后在夸克网盘查看');
  }
}

export function friendlyQuarkError(error) {
  if (error instanceof QuarkError) {
    if (error.status === 401) return error.message || 'Cookie 已失效，请重新登录夸克网页并复制 Cookie';
    if (error.code === 41006) return '分享链接不存在或已失效';
    if (error.code === 41004) return '分享链接已过期';
    if (error.code === 41010) return '提取码不正确';
    return error.message;
  }
  if (error instanceof HttpError) return error.message;
  return error?.message || '夸克操作失败';
}
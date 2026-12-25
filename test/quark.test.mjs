import assert from 'node:assert/strict';
import test from 'node:test';

import { QuarkClient, QuarkError } from '../src/quark.mjs';

const originalFetch = globalThis.fetch;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function installMock(handler) {
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url || input.href || input.toString();
    return handler(url, init);
  };
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('verifyShare returns metadata for a live share', async () => {
  installMock(async (url) => {
    if (url.includes('/share/sharepage/token')) {
      return jsonResponse({ status: 200, code: 0, data: { stoken: 'st', title: '测试资源', expired_at: Date.now() + 1e9 } });
    }
    if (url.includes('/share/sharepage/detail')) {
      return jsonResponse({
        status: 200,
        code: 0,
        data: {
          share: { title: '测试资源', size: 1024 ** 3, all_file_num: 2, first_file: { file_name: 'A.mkv' } },
          list: [{ file_name: 'A.mkv', dir: false, size: 100 }, { file_name: 'B.mkv', dir: false, size: 200 }],
        },
        metadata: { _total: 2 },
      });
    }
    throw new Error(`unexpected ${url}`);
  });
  const client = new QuarkClient('');
  const result = await client.verifyShare('https://pan.quark.cn/s/abc123');
  assert.equal(result.ok, true);
  assert.equal(result.title, '测试资源');
  assert.equal(result.fileCount, 2);
  assert.equal(result.size, 1024 ** 3);
});

test('verifyShare maps a missing share to expired/invalid state', async () => {
  installMock(async () => jsonResponse({ status: 404, code: 41006, message: '分享不存在' }, 404));
  const client = new QuarkClient('');
  const result = await client.verifyShare('https://pan.quark.cn/s/abc123');
  assert.equal(result.ok, false);
  assert.equal(result.state, 'expired');
  assert.match(result.message, /分享不存在/);
});

test('getAccount rejects an empty account payload', async () => {
  installMock(async () => jsonResponse({ success: true, data: {}, code: 'OK' }));
  const client = new QuarkClient('__pus=fake');
  await assert.rejects(() => client.getAccount(), (error) => {
    assert.ok(error instanceof QuarkError);
    assert.match(error.message, /Cookie/);
    return true;
  });
});

test('saveShare creates folders, saves fids and waits for the task', async () => {
  const calls = [];
  let taskPolls = 0;
  installMock(async (url, init) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (url.includes('/share/sharepage/token')) {
      return jsonResponse({ status: 200, code: 0, data: { stoken: 'st', title: '测试资源' } });
    }
    if (url.includes('/share/sharepage/detail')) {
      return jsonResponse({
        status: 200,
        code: 0,
        data: {
          share: { title: '测试资源', size: 123, all_file_num: 2 },
          list: [
            { fid: 'f1', share_fid_token: 't1', file_name: 'A.mkv', dir: false },
            { fid: 'f2', share_fid_token: 't2', file_name: 'B.mkv', dir: false },
            { fid: 'ad', share_fid_token: 'ta', file_name: '扫码进群.txt', dir: false },
          ],
        },
        metadata: { _total: 3 },
      });
    }
    if (url.includes('/file/info/path_list')) {
      return jsonResponse({ status: 200, code: 0, data: [{ fid: 'base-fid', file_path: '/QuarkHunter' }] });
    }
    if (url.includes('/file/sort')) {
      return jsonResponse({ status: 200, code: 0, data: { list: [] } });
    }
    if (url.endsWith('/file') || url.includes('/1/clouddrive/file?')) {
      return jsonResponse({ status: 200, code: 0, data: { fid: 'folder-fid' } });
    }
    if (url.includes('/share/sharepage/save')) {
      return jsonResponse({ status: 200, code: 0, data: { task_id: 'task-1' } });
    }
    if (url.includes('/task?')) {
      taskPolls += 1;
      return jsonResponse({ status: 200, code: 0, data: { status: taskPolls >= 2 ? 2 : 1, task_title: '保存' } });
    }
    throw new Error(`unexpected ${url}`);
  });

  const client = new QuarkClient('__pus=fake; __puus=fake');
  const result = await client.saveShare({
    url: 'https://pan.quark.cn/s/abc123',
    title: '测试资源',
    saveDir: 'QuarkHunter',
    filterAds: true,
  });

  assert.equal(result.ok, true);
  assert.equal(result.savePath, '/QuarkHunter/测试资源');
  assert.equal(result.fileCount, 2);
  assert.equal(taskPolls, 2);

  const saveCall = calls.find((call) => call.url.includes('/share/sharepage/save'));
  assert.ok(saveCall);
  assert.deepEqual(saveCall.body.fid_list, ['f1', 'f2']);
  assert.deepEqual(saveCall.body.fid_token_list, ['t1', 't2']);
  assert.equal(saveCall.body.to_pdir_fid, 'folder-fid');
  assert.equal(saveCall.body.scene, 'link');
});
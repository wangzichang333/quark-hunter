import assert from 'node:assert/strict';
import test from 'node:test';

import { searchAmu } from '../src/engines/amu.mjs';
import { searchGugeso } from '../src/engines/gugeso.mjs';
import { searchHaitunsou } from '../src/engines/haitunsou.mjs';
import { searchIkantv } from '../src/engines/ikantv.mjs';
import { searchKkv } from '../src/engines/kkv.mjs';
import { searchMeitizy } from '../src/engines/meitizy.mjs';
import { searchMelost } from '../src/engines/melost.mjs';
import { clearPanshareCache, searchPanshare } from '../src/engines/panshare.mjs';
import { searchPansou } from '../src/engines/pansou.mjs';
import { searchQlf } from '../src/engines/qlf.mjs';
import { searchQuarkres } from '../src/engines/quarkres.mjs';
import { searchXbkjz } from '../src/engines/xbkjz.mjs';
import { searchYunso } from '../src/engines/yunso.mjs';

const originalFetch = globalThis.fetch;

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function withFetch(mock, fn) {
  globalThis.fetch = mock;
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('melost adapter parses direct quark links and cleans titles', async () => {
  await withFetch(async (url, options) => {
    assert.match(String(url), /melost\.cn\/v1\/search\/disk/);
    const body = JSON.parse(options.body);
    return jsonResponse({
      code: 200,
      data: {
        list: [
          {
            disk_name: '201039_L <em>流浪地球</em> 2',
            disk_pass: 'ab12',
            link: 'https://pan.quark.cn/s/abc123?pwd=ab12',
            shared_time: '2026-08-04 20:13:08',
            size: 1024,
            files: 'file:流浪地球2.mp4\nfile:cover.jpg',
          },
          { disk_name: '百度资源', link: 'https://pan.baidu.com/s/1xyz' },
        ],
      },
    });
  }, async () => {
    const payload = await searchMelost({ q: '流浪地球' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '流浪地球 2');
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/abc123');
    assert.equal(payload.results[0].passcode, 'ab12');
    assert.match(payload.results[0].description, /流浪地球2\.mp4/);
  });
});

test('meitizy adapter strips markdown-ish title prefixes', async () => {
  await withFetch(async (url) => {
    assert.match(String(url), /apis\.451024\.xyz\/api\/media\/search/);
    return jsonResponse({
      data: [
        {
          title: '名称**: 流浪地球 (2019) 4K HDR**',
          link: 'https://pan.quark.cn/s/def456',
          content: '夸克网盘资源合集',
          created_at: '2026-12-19T04:38:35Z',
        },
      ],
    });
  }, async () => {
    const payload = await searchMeitizy({ q: '流浪地球' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '流浪地球 (2019) 4K HDR');
    assert.equal(payload.results[0].description, '夸克网盘资源合集');
  });
});

test('haitunsou adapter extracts embedded JSON list', async () => {
  const html = `<html><script>const list = JSON.parse('[{"id":1,"title":"三体","url":"https:\\/\\/pan.quark.cn\\/s\\/aaa111","times":"2026-12-23","code":null}]');</script></html>`;
  await withFetch(async () => new Response(html, { status: 200 }), async () => {
    const payload = await searchHaitunsou({ q: '三体' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '三体');
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/aaa111');
  });
});

test('ikantv adapter keeps only quark links', async () => {
  await withFetch(async () => jsonResponse({
    code: 0,
    data: [
      {
        title: '三体',
        content: '合集',
        datetime: '2026-12-23T13:25:46+08:00',
        links: [
          { type: 'xunlei', url: 'https://pan.xunlei.com/s/xyz' },
          { type: 'quark', url: 'https://pan.quark.cn/s/bbb222', password: '9x7k' },
        ],
      },
    ],
  }), async () => {
    const payload = await searchIkantv({ q: '三体' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/bbb222');
    assert.equal(payload.results[0].passcode, '9x7k');
  });
});

test('yunso adapter parses new html and old fallback', async () => {
  const html = '<a onclick="open_sid(this)" url="https://pan.quark.cn/s/ccc333?" pa="">流浪地球</a>';
  await withFetch(async (url) => {
    if (String(url).includes('/api/Core/search2')) {
      return jsonResponse({ code: 0, data: html });
    }
    return jsonResponse({ Data: [] });
  }, async () => {
    const payload = await searchYunso({ q: '流浪地球' });
    assert.ok(payload.results.length >= 1);
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/ccc333');
  });
});

test('amu adapter reads quark links from WordPress content', async () => {
  await withFetch(async (url) => {
    assert.match(String(url), /amuyouxi\.cn\/wp-json\/wp\/v2\/posts/);
    return jsonResponse([
      {
        title: { rendered: '黑神话：悟空' },
        link: 'https://amuyouxi.cn/game/1',
        modified: '2026-12-20T10:00:00',
        content: {
          rendered: '<p>游戏介绍</p><a href="https://pan.quark.cn/s/amu111">夸克</a><a href="https://pan.baidu.com/s/1bg">百度</a>',
        },
      },
    ]);
  }, async () => {
    const payload = await searchAmu({ q: '黑神话' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '黑神话：悟空');
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/amu111');
    assert.match(payload.results[0].description, /游戏介绍/);
    assert.equal(payload.results[0].source, 'amu');
  });
});

test('kkv adapter reads search entries and detail-page quark links', async () => {
  await withFetch(async (url) => {
    if (String(url).includes('?s=')) {
      return new Response(`
        <h2 class="entry-title"><a href="https://kkv.q-23.cn/archives/1">三体</a></h2>
        <h2 class="entry-title"><a href="https://kkv.q-23.cn/archives/2">无关内容</a></h2>
      `, { status: 200 });
    }
    return new Response(`
      <html><h1 class="entry-title">三体 全集</h1>
      <div class="entry-content"><p>科幻剧集</p><a href="https://pan.quark.cn/s/kkv222?pwd=ab12">夸克</a></div>
      <time class="updated" datetime="2026-12-19">2026-12-19</time></html>
    `, { status: 200 });
  }, async () => {
    const payload = await searchKkv({ q: '三体' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '三体 全集');
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/kkv222');
    assert.equal(payload.results[0].passcode, 'ab12');
  });
});

test('quarkres adapter keeps only Quark links from search payload', async () => {
  await withFetch(async (url) => {
    assert.match(String(url), /squark\.cc\.cd\/api\/search/);
    return jsonResponse({
      code: 200,
      total: 2,
      data: [
        {
          title: '流浪地球2',
          content: '<b>科幻电影</b>',
          datetime: '2026-12-18',
          links: [
            { url: 'https://pan.quark.cn/s/qr333', password: '12ab' },
            { url: 'https://pan.baidu.com/s/1baidu' },
          ],
        },
      ],
    });
  }, async () => {
    const payload = await searchQuarkres({ q: '流浪地球' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '流浪地球2');
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/qr333');
    assert.equal(payload.results[0].passcode, '12ab');
    assert.match(payload.meta.note, /2/);
  });
});

test('panshare adapter maps game names to Quark resource bundles', async () => {
  clearPanshareCache();
  await withFetch(async (url) => {
    if (String(url).endsWith('resources.json')) {
      return jsonResponse({
        updated: '2026-09-04',
        items: [
          {
            no: 4,
            name: '3DS全汉化合集',
            cat: '掌机游戏',
            size: '277.2 GB',
            sizeGB: 277.2,
            fileNum: 179,
            link: 'https://pan.quark.cn/s/ps111',
          },
        ],
      });
    }
    return jsonResponse({
      updated: '2026-09-08',
      items: [['塞尔达传说：旷野之息', 4]],
    });
  }, async () => {
    const payload = await searchPanshare({ q: '塞尔达' });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '塞尔达传说：旷野之息');
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/ps111');
    assert.match(payload.results[0].description, /3DS全汉化合集/);
    assert.match(payload.meta.note, /复古游戏/);
  });
  clearPanshareCache();
});

test('pansou adapter requests res=all and reads raw result links', async () => {
  await withFetch(async (url) => {
    assert.match(String(url), /so\.252035\.xyz\/api\/search/);
    assert.match(String(url), /res=all/);
    return jsonResponse({
      code: 0,
      data: {
        total: 1,
        results: [
          {
            title: '流浪地球 2019',
            content: '名称：流浪地球 2019 4K HDR',
            datetime: '2026-12-20T10:00:00+08:00',
            links: [
              { type: 'quark', url: 'https://pan.quark.cn/s/ps888', password: '1a2b' },
              { type: 'baidu', url: 'https://pan.baidu.com/s/1nope' },
            ],
          },
        ],
      },
    });
  }, async () => {
    const payload = await searchPansou({ q: '流浪地球', timeout: 15_000 });
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, '流浪地球 2019 4K HDR');
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/ps888');
    assert.equal(payload.results[0].passcode, '1a2b');
    assert.match(payload.results[0].source, /pansou/);
  });
});

test('qlf and xbkjz mirrors use their own PanSou-compatible endpoints', async () => {
  const calls = [];
  await withFetch(async (url) => {
    calls.push(String(url));
    if (String(url).includes('so.qlf.net.cn')) {
      return jsonResponse({
        code: 0,
        data: {
          merged_by_type: {
            quark: [{ note: 'QLF 资源', url: 'https://pan.quark.cn/s/qlf1', source: 'plugin:melost' }],
          },
        },
      });
    }
    return jsonResponse({
      code: 0,
      data: {
        merged_by_type: {
          quark: [{ note: '小宝资源', url: 'https://pan.quark.cn/s/xb1', source: 'tg:Quark_Movies' }],
        },
      },
    });
  }, async () => {
    const qlf = await searchQlf({ q: '三体', timeout: 12_000 });
    const xb = await searchXbkjz({ q: '三体', timeout: 22_000 });
    assert.equal(qlf.results[0].url, 'https://pan.quark.cn/s/qlf1');
    assert.match(qlf.results[0].source, /^qlf:/);
    assert.equal(xb.results[0].url, 'https://pan.quark.cn/s/xb1');
    assert.match(xb.results[0].source, /^xbkjz:/);
    assert.ok(calls.some((item) => item.includes('so.qlf.net.cn')));
    assert.ok(calls.some((item) => item.includes('pan.xbkjz.icu')));
  });
});

test('gugeso adapter parses SSE events and decrypts Quark URLs', async () => {
  const sse = [
    '线路：夸克网盘',
    '',
    'data: {"title":"流浪地球","url":"/enc/a","datetime":"2026-12-25T10:00:00+08:00","is_type":0}',
    '',
    'data: {"title":"三体","url":"/enc/b","datetime":"0001-01-01T00:00:00Z","is_type":0}',
    '',
    'data: [DONE]',
    '',
  ].join('\n');
  await withFetch(async (url, options = {}) => {
    if (String(url).includes('/api/other/web_search')) {
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream; charset=UTF-8' } });
    }
    assert.match(String(url), /api\/other\/decrypt_urls/);
    assert.equal(options.method, 'POST');
    const body = JSON.parse(options.body);
    assert.deepEqual(body.urls, ['/enc/a', '/enc/b']);
    return jsonResponse({
      code: 200,
      data: { urls: ['https://pan.quark.cn/s/gu1', 'https://pan.quark.cn/s/gu2'] },
    });
  }, async () => {
    const payload = await searchGugeso({ q: '流浪地球', timeout: 12_000 });
    assert.equal(payload.results.length, 2);
    assert.equal(payload.results[0].url, 'https://pan.quark.cn/s/gu1');
    assert.equal(payload.results[0].datetime, '2026-12-25T02:00:00.000Z');
    assert.equal(payload.results[1].datetime, '');
    assert.match(payload.meta.note, /解密/);
  });
});

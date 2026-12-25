import assert from 'node:assert/strict';
import test from 'node:test';

import {
  extractQuarkLinks,
  normalizeDate,
  normalizePasscode,
  parseQuarkShare,
  sanitizeFolderName,
  withPasscode,
} from '../src/util.mjs';
import { sanitizeSaveDir } from '../src/config.mjs';

test('parseQuarkShare extracts id and passcode', () => {
  assert.deepEqual(parseQuarkShare('https://pan.quark.cn/s/abc123?pwd=9x7k'), {
    pwdId: 'abc123',
    passcode: '9x7k',
    url: 'https://pan.quark.cn/s/abc123',
  });
  assert.equal(parseQuarkShare('https://example.com/s/abc123'), null);
  assert.equal(parseQuarkShare(''), null);
});

test('extractQuarkLinks handles escaped and bare urls', () => {
  const links = extractQuarkLinks(
    'A https:\\/\\/pan.quark.cn\\/s\\/aaaa1111 B pan.quark.cn/s/bbbb2222 C https://pan.quark.cn/s/aaaa1111',
  );
  assert.deepEqual(links.map((item) => item.pwdId), ['aaaa1111', 'bbbb2222']);
});

test('extractQuarkLinks keeps passcode query parameters', () => {
  const links = extractQuarkLinks('链接 https://pan.quark.cn/s/abc123?pwd=9x7k 提取码');
  assert.equal(links[0].pwdId, 'abc123');
  assert.equal(links[0].passcode, '9x7k');
});

test('withPasscode returns canonical url', () => {
  assert.equal(withPasscode('https://pan.quark.cn/s/abc123', '9x7k'), 'https://pan.quark.cn/s/abc123?pwd=9x7k');
  assert.equal(withPasscode('https://pan.quark.cn/s/abc123', ''), 'https://pan.quark.cn/s/abc123');
});

test('normalizePasscode only keeps safe characters', () => {
  assert.equal(normalizePasscode('提取码：ab12'), 'ab12');
  assert.equal(normalizePasscode(' ab-12 '), 'ab12');
});

test('normalizeDate supports seconds, milliseconds and date strings', () => {
  assert.equal(normalizeDate(1797773783), '2026-12-20T13:36:23.000Z');
  assert.equal(normalizeDate(1797773783000), '2026-12-20T13:36:23.000Z');
  assert.equal(normalizeDate('2026-12-20'), '2026-12-20T00:00:00.000Z');
  assert.equal(normalizeDate(''), '');
});

test('folder names are windows-safe and bounded', () => {
  assert.equal(sanitizeFolderName('a/b:c*?'), 'a b c');
  assert.equal(sanitizeFolderName('CON'), '_CON');
  assert.ok(sanitizeFolderName('长'.repeat(100)).length <= 60);
  assert.equal(sanitizeSaveDir('我的/资源/'), '我的/资源');
  assert.equal(sanitizeSaveDir('../../etc'), 'etc');
});
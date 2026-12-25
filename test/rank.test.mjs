import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeNumbers, rankResults, scoreResult } from '../src/rank.mjs';

function sample(title, id, extra = {}) {
  return {
    title,
    url: `https://pan.quark.cn/s/${id}`,
    passcode: '',
    source: 'yunso',
    datetime: '2026-12-01T00:00:00.000Z',
    ...extra,
  };
}

test('normalizeNumbers converts Chinese season numbers', () => {
  assert.equal(normalizeNumbers('庆余年 第二季'), '庆余年 第2季');
  assert.equal(normalizeNumbers('全十二季'), '全12季');
});

test('exact title beats a vaguely related title', () => {
  const exact = scoreResult('流浪地球2', sample('流浪地球2 4K REMUX 国语中字', 'aaaaaaaaaaaa'));
  const vague = scoreResult('流浪地球2', sample('地球脉动 第二季', 'bbbbbbbbbbbb'));
  assert.ok(exact.score > vague.score, `${exact.score} should beat ${vague.score}`);
  assert.ok(exact.score >= 90);
});

test('best result is the exact match and unrelated results are capped', () => {
  const ranked = rankResults([
    sample('三体 电视剧 4K', 'aaaaaaaaaaaa'),
    sample('流浪地球2 4K 蓝光原盘', 'bbbbbbbbbbbb'),
    sample('流浪地球 1-2 合集', 'cccccccccccc'),
    sample('地球脉动 第二季', 'dddddddddddd'),
  ], '流浪地球2');
  assert.equal(ranked.best.pwdId, 'bbbbbbbbbbbb');
  assert.ok(ranked.results.at(-1).score < 60);
  assert.equal(ranked.stats.unique, 4);
});

test('movie sequel numbers are not mislabelled as seasons', () => {
  const scored = scoreResult('流浪地球2', sample('流浪地球2 4K UHD', 'aaaaaaaaaaaa'));
  assert.ok(scored.score >= 90);
  assert.ok(!scored.reasons.some((reason) => reason.includes('季')));
});

test('duplicate share ids merge sources and same title becomes copies', () => {
  const ranked = rankResults([
    sample('流浪地球2 4K', 'aaaaaaaaaaaa', { source: 'yunso' }),
    sample('流浪地球2 4K', 'aaaaaaaaaaaa', { source: 'pansou:tg:Quark_Movies' }),
    sample('流浪地球2 1080P', 'bbbbbbbbbbbb', { source: 'panxiaozi' }),
  ], '流浪地球2');
  assert.equal(ranked.stats.unique, 2);
  assert.equal(ranked.results.length, 1);
  assert.equal(ranked.results[0].pwdId, 'aaaaaaaaaaaa');
  assert.ok(ranked.results[0].sources.length >= 2);
  assert.equal(ranked.results[0].copies.length, 1);
});

test('dead links sink below live links', () => {
  const ranked = rankResults([
    sample('流浪地球2 4K', 'aaaaaaaaaaaa', {
      verified: { ok: false, state: 'expired', message: '分享已过期' },
    }),
    sample('流浪地球2 1080P', 'bbbbbbbbbbbb', {
      verified: { ok: true, state: 'ok', title: '流浪地球2' },
    }),
  ], '流浪地球2');
  assert.equal(ranked.results[0].pwdId, 'bbbbbbbbbbbb');
  assert.equal(ranked.results[0].dead, false);
  assert.equal(ranked.results[1].dead, true);
});

test('season match is rewarded', () => {
  const right = scoreResult('庆余年 第二季', sample('庆余年2 4K 全36集', 'aaaaaaaaaaaa'));
  const wrong = scoreResult('庆余年 第二季', sample('庆余年 第一季 全46集', 'bbbbbbbbbbbb'));
  assert.ok(right.score > wrong.score, `${right.score} should beat ${wrong.score}`);
});

test('spam titles are penalized', () => {
  const good = scoreResult('奥本海默', sample('奥本海默 4K 蓝光原盘', 'aaaaaaaaaaaa'));
  const spam = scoreResult('奥本海默', sample('奥本海默 扫码加微信 公众号防失联', 'bbbbbbbbbbbb'));
  assert.ok(good.score > spam.score);
});
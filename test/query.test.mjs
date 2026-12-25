import assert from 'node:assert/strict';
import test from 'node:test';

import { buildQueryVariants, compactCjk } from '../src/query.mjs';

test('compactCjk removes spaces between Chinese characters', () => {
  assert.equal(compactCjk('三体 电视剧'), '三体电视剧');
  assert.equal(compactCjk('流浪地球2 4K'), '流浪地球2 4K');
  assert.equal(compactCjk('Python 编程'), 'Python 编程');
});

test('variants keep the original intent and add a modifier-free fallback', () => {
  assert.deepEqual(buildQueryVariants('三体 电视剧'), ['三体电视剧', '三体']);
  assert.deepEqual(buildQueryVariants('流浪地球2 4K'), ['流浪地球2 4K', '流浪地球2']);
  assert.deepEqual(buildQueryVariants('The Lord of the Rings'), ['The Lord of the Rings']);
});

test('no-space variant is not generated when digits are present', () => {
  assert.ok(!buildQueryVariants('流浪地球2 4K').includes('流浪地球24K'));
});
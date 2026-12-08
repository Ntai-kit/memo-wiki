/**
 * sort.test.mjs — サイドバーのページ一覧の並べ方
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sortPages, normalizeSort, SORTS, DEFAULT_SORT } from '../src/renderer/js/sort.js';

const pages = [
  { id: 'a', title: '10. 端役の兵士', updatedAt: '2026-12-01T00:00:00.000Z' },
  { id: 'b', title: '2. フランチェスカ', updatedAt: '2026-12-08T00:00:00.000Z' },
  { id: 'c', title: 'あいさつ', updatedAt: '2026-11-01T00:00:00.000Z' },
  { id: 'd', title: 'かきくけこ', updatedAt: '2026-12-05T00:00:00.000Z' },
];
const ids = (list) => list.map((p) => p.id).join('');

test('更新が新しい順・古い順', () => {
  assert.equal(ids(sortPages(pages, 'updated-desc')), 'bdac');
  assert.equal(ids(sortPages(pages, 'updated-asc')), 'cadb');
});

test('名前順では数字を数の大きさで比べる(2 が 10 より先)', () => {
  assert.equal(ids(sortPages(pages, 'title-asc')), 'bacd');
  assert.equal(ids(sortPages(pages, 'title-desc')), 'dcab');
});

test('名前が同じページは更新が新しい順に並ぶ', () => {
  const same = [
    { id: 'old', title: '無題のページ', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'new', title: '無題のページ', updatedAt: '2026-02-01T00:00:00.000Z' },
  ];
  assert.equal(ids(sortPages(same, 'title-asc')), 'newold');
  assert.equal(ids(sortPages(same, 'title-desc')), 'newold');
});

test('元の配列は並べ替えない', () => {
  const copy = [...pages];
  sortPages(pages, 'title-asc');
  assert.deepEqual(pages, copy);
});

test('知らない並べ方は既定(更新が新しい順)になる', () => {
  assert.equal(normalizeSort('nope'), DEFAULT_SORT);
  assert.equal(normalizeSort(undefined), DEFAULT_SORT);
  assert.equal(normalizeSort('__proto__'), DEFAULT_SORT);
  assert.equal(ids(sortPages(pages, 'nope')), 'bdac');
});

test('メニューの並べ方はどれも並べ替えられる', () => {
  for (const s of SORTS) assert.equal(normalizeSort(s.id), s.id);
});

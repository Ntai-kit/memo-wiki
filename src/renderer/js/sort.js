/**
 * sort.js — サイドバーのページ一覧の並べ方
 *
 * 責務:
 *   - 選べる並べ方の一覧(メニューに出す名前とボタンに出す短い名前)
 *   - ページの配列を、選んだ並べ方で並べ替える
 *
 * 画面の操作は pages.js が担当する。ここは並べ替えの計算だけなので、
 * 画面が無くても単体テストできる。
 */

/**
 * 選べる並べ方。メニューにはこの順に出す(group が変わるところに区切り線を入れる)。
 * label はメニューの項目名、short は並べ替えボタンに出す短い名前。
 */
export const SORTS = [
  { id: 'updated-desc', group: 'updated', label: '更新が新しい順', short: '更新順' },
  { id: 'updated-asc', group: 'updated', label: '更新が古い順', short: '更新が古い順' },
  { id: 'title-asc', group: 'title', label: '名前順(あ→ん)', short: '名前順' },
  { id: 'title-desc', group: 'title', label: '名前の逆順(ん→あ)', short: '名前の逆順' },
];

/** これまでの並び(更新が新しい順)を既定にする */
export const DEFAULT_SORT = 'updated-desc';

/** 名前は日本語の並びで比べ、数字は数の大きさで比べる(「2.」が「10.」より先) */
const collator = new Intl.Collator('ja', { numeric: true });

const byTitle = (a, b) => collator.compare(a.title || '', b.title || '');
const byUpdated = (a, b) => (a.updatedAt < b.updatedAt ? -1 : a.updatedAt > b.updatedAt ? 1 : 0);

/**
 * 並べ方ごとの比べ方。
 * 名前が同じなら更新が新しい順、更新日時が同じなら名前順にして、並びが毎回変わらないようにする。
 */
const COMPARE = {
  'updated-desc': (a, b) => byUpdated(b, a) || byTitle(a, b),
  'updated-asc': (a, b) => byUpdated(a, b) || byTitle(a, b),
  'title-asc': (a, b) => byTitle(a, b) || byUpdated(b, a),
  'title-desc': (a, b) => byTitle(b, a) || byUpdated(b, a),
};

/** 知らない並べ方(古い設定など)なら既定の並べ方にする */
export function normalizeSort(id) {
  return Object.hasOwn(COMPARE, id) ? id : DEFAULT_SORT;
}

/** ページの配列を並べ替えた新しい配列を返す(元の配列は変えない) */
export function sortPages(pages, id) {
  return [...pages].sort(COMPARE[normalizeSort(id)]);
}

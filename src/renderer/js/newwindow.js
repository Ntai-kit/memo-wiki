/**
 * newwindow.js — メモを新しいウィンドウで開く操作
 *
 * 責務:
 *   - 右クリックで「新しいウィンドウで開く」のメニューを出す
 *     (メニューそのものは Windows 標準のものを、メイン側が出す)
 *   - 中クリック(ホイールのクリック)で、すぐ新しいウィンドウで開く
 *
 * ページ一覧(pages.js)と本文中の内部リンク(links.js)から使う。
 */
import * as api from './api.js';

/** 中クリックのボタン番号 */
const MIDDLE_BUTTON = 1;

/**
 * 要素の中で右クリック・中クリックされたら、そのページを新しいウィンドウで開けるようにする。
 * @param {HTMLElement} element 操作を受け付ける要素
 * @param {(target: Element) => (string|null)} pageIdAt クリックされた場所のページID(ページでなければ null)
 */
export function attach(element, pageIdAt) {
  element.addEventListener('contextmenu', (event) => {
    const pageId = pageIdAt(event.target);
    if (!pageId) return;
    event.preventDefault();
    api.showPageMenu(pageId);
  });

  // 中ボタンを押した時点で既定の動作(自動スクロール)を止める
  element.addEventListener('mousedown', (event) => {
    if (event.button === MIDDLE_BUTTON && pageIdAt(event.target)) event.preventDefault();
  });

  element.addEventListener('auxclick', (event) => {
    if (event.button !== MIDDLE_BUTTON) return;
    const pageId = pageIdAt(event.target);
    if (!pageId) return;
    event.preventDefault();
    api.openPageInNewWindow(pageId);
  });
}

/**
 * app.js — アプリ全体のまとめ役
 *
 * 責務:
 *   - 「いま開いているページ」の状態管理
 *   - ページの読み込み・保存・新規作成
 *   - ごみ箱への出し入れと完全な削除
 *   - エディタ画面と関連マップ画面の切り替え
 *   - ほかのウィンドウやアプリの外(Claude のナレッジのスクリプトなど)での変更に合わせ直す
 *     (同じページをほかでも書き換えたときの上書き防止)
 *   - 各モジュール(editor / cover / links / images / paste / pages / search /
 *     graph / updates / guide / whatsnew / repaint / toc / videos / datatools / folders)の初期化と連携
 *
 * 個々の機能の詳細は各モジュールに任せ、ここでは
 * 「何をどの順番でつなぐか」だけを書く。
 */
import * as api from './api.js';
import * as editor from './editor.js';
import * as cover from './cover.js';
import * as links from './links.js';
import * as images from './images.js';
import * as paste from './paste.js';
import * as pages from './pages.js';
import * as search from './search.js';
import * as graph from './graph.js';
import * as updates from './updates.js';
import * as guide from './guide.js';
import * as whatsnew from './whatsnew.js';
import * as repaint from './repaint.js';
import * as toc from './toc.js';
import * as videos from './videos.js';
import * as datatools from './datatools.js';
import * as folders from './folders.js';
import * as confirmDialog from './confirm.js';
import { AUTOSAVE_DELAY_MS, createSerialQueue, createDebouncer, fieldsKey } from './autosave.js';

const titleInput = document.getElementById('page-title');
const saveStatus = document.getElementById('save-status');
const editorPane = document.getElementById('editor-pane');
const mapPane = document.getElementById('map-pane');
const trashBanner = document.getElementById('trash-banner');
const conflictBanner = document.getElementById('conflict-banner');

let currentPageId = null; // 開いているページのID(未保存の新規ページは null)

/* ---------- 自動保存 ----------
   本文・タイトル・サブタイトル・トップ画像が変わったら、打つ手が止まってから
   AUTOSAVE_DELAY_MS 後に保存する。前回保存した(または開いた)ときの内容と同じなら保存しない。
   保存は saveQueue で1件ずつ行い、自動保存と Ctrl+S が重なっても同時に書き込まない
   (重なると、新規ページが2つできることがある)。 */
const saveQueue = createSerialQueue();
const autosaver = createDebouncer(() => {
  // 失敗は saveCurrentPage が画面に出している。未保存のままにして、次の編集でまた保存を試みる
  saveCurrentPage({ auto: true }).catch(() => (dirty = true));
}, AUTOSAVE_DELAY_MS);
let lastSavedKey = '';   // 前回保存した(または開いた)ときの内容(fieldsKey)
let dirty = false;       // 保存していない変更があるか
let conflicted = false;  // ほかでこのページが変わったのに、こちらにも保存していない変更がある
let conflictSource = 'unknown'; // どこで変わったか('window' | 'external' | 'unknown')
let openedUpdatedAt = null;     // 開いた(または最後に保存した)ときのページの updatedAt

/** 変わった場所を、案内の文に使う言い方にする */
const CHANGED_PLACE = {
  window: '別のウィンドウで',
  external: 'アプリの外で',
  unknown: 'ほかのウィンドウかアプリの外で',
};

/** 上書きの確認で「やめる」を選んだときの失敗(呼んだ側は先へ進まない) */
class SaveCancelled extends Error {}

/** 編集されたかもしれないときに呼ぶ。内容が変わっていれば自動保存を予約する */
function markDirty() {
  if (fieldsKey(collectFields()) === lastSavedKey) {
    // 元に戻した(または開いただけ)なら保存しない
    autosaver.cancel();
    if (dirty) setStatus('');
    dirty = false;
    return;
  }
  if (!dirty) setStatus('未保存の変更があります');
  dirty = true;
  autosaver.schedule();
}

/** いまの編集内容を「保存済み」として覚える(ページを開いた直後・保存した直後) */
function markClean(fields = collectFields()) {
  autosaver.cancel();
  lastSavedKey = fieldsKey(fields);
  dirty = false;
  setConflicted(false);
}

/**
 * 「別のウィンドウで変更されました」の案内を出す / 消す。
 * source はどこで変わったか('window' | 'external' | 'unknown')
 */
function setConflicted(value, source = 'unknown') {
  conflicted = value;
  conflictBanner.hidden = !value;
  if (!value) return;
  conflictSource = source;
  conflictBanner.querySelector('span').textContent =
    `このページは${CHANGED_PLACE[source]}変更されました。`;
}

/* ---------- ページ操作 ---------- */

/** 現在の編集内容を1つのオブジェクトにまとめる */
function collectFields() {
  return {
    title: titleInput.value.trim(),
    subtitle: cover.getSubtitle(),
    cover: cover.getCover(),
    html: editor.getHTML(),
    folderId: folders.getSelected(),
  };
}

/** ページを開く(移動前に編集中の内容を自動保存する)。開けたら true を返す */
async function openPage(pageId) {
  await saveCurrentPage({ silent: true });
  const page = await api.loadPage(pageId);
  if (!page) return false;
  showPage(page);
  showEditor(); // マップから開いた場合はエディタに戻る

  // 昔のバージョンで入れた動画の埋め込みを動画カードに置き換える。
  // 通信を伴うので待たずに進め、終わったら知らせるだけにする
  // (置き換えた結果は次に保存されたときにファイルへ反映される)。
  upgradeVideosInBackground(page.id);
  return true;
}

/** 読み込んだページを編集欄に出す(保存はしない) */
function showPage(page) {
  currentPageId = page.id;
  openedUpdatedAt = page.updatedAt;
  titleInput.value = page.title;
  cover.setPage({ cover: page.cover, subtitle: page.subtitle });
  folders.setSelected(page.folderId);
  pages.setCurrentFolder(page.folderId); // 「新規ページ」などはこのページのフォルダに作る
  trashBanner.hidden = !page.trashedAt;
  editor.setHTML(page.html);
  toc.refresh(); // 保存されていた目次を最新の見出しで作り直す
  markClean(); // 開いただけでは保存しない(目次を作り直した分も含めて「保存済み」とみなす)
  pages.setActive(page.id);
  setStatus('');
}

/** 開いているページの古い動画埋め込みを、裏で動画カードに置き換える */
async function upgradeVideosInBackground(pageId) {
  const replaced = await videos.upgradeOldEmbeds();
  if (replaced > 0 && currentPageId === pageId) {
    setStatus(`動画${replaced}件を動画カードにしました`);
  }
}

/**
 * 編集中のページを保存する。
 * silent … ページの切り替えなどの前に保存する(表示を出さない。変わっていなければ保存しない)
 * auto   … 自動保存(変わっていなければ保存しない)
 * どちらでもなければ「保存」ボタン・Ctrl+S で、変わっていなくても保存する。
 * 保存できなかったときは画面に出してから失敗を返す(呼んだ側は先へ進まない)。
 *
 * ほかのウィンドウやアプリの外でこのページが変わっていたら、自動保存では上書きしない。
 * ページの切り替えなどの前(silent)は上書きしてよいかを確かめ、やめたら SaveCancelled で失敗を返す。
 * beforeAsk は、その確かめを出す直前に呼ぶ処理(ウィンドウを閉じるときに使う)。
 * 変わっていると分かっている(conflicted)ときの「保存」ボタン・Ctrl+S は、
 * 利用者が選んだ操作なので確かめずに上書きする。
 *
 * 変わったことの知らせ(data:changed)が届く前に保存することもあるので、
 * 上書きしてよいと決まっていなければ、保存の直前に savePageIfUnchanged でもう一度確かめる。
 */
function saveCurrentPage({ silent = false, auto = false, beforeAsk = () => {} } = {}) {
  return saveQueue.run(async () => {
    const fields = collectFields();
    // まっさらな新規ページ(タイトルも本文も空)は保存しない
    if (currentPageId === null && !fields.title && !editor.element().textContent.trim()) return;
    if ((silent || auto) && currentPageId !== null && fieldsKey(fields) === lastSavedKey) return;
    if (conflicted && auto) return;
    if (conflicted && silent) {
      beforeAsk();
      if (!(await confirmOverwrite())) throw new SaveCancelled();
    }

    let page;
    try {
      if (conflicted) {
        page = await api.savePage(currentPageId, fields); // 上書きすると決まっている
      } else {
        const result = await api.savePageIfUnchanged(currentPageId, fields, openedUpdatedAt);
        if (result.conflict) {
          // ほかで変わっていた。勝手に上書きせず、案内を出して利用者に選んでもらう
          autosaver.cancel();
          setConflicted(true);
          if (!silent) return;
          beforeAsk();
          if (!(await confirmOverwrite())) throw new SaveCancelled();
          page = await api.savePage(currentPageId, fields);
        } else {
          page = result.page;
        }
      }
    } catch (error) {
      if (error instanceof SaveCancelled) throw error;
      console.error('[app] ページを保存できませんでした', error);
      setStatus('保存できませんでした');
      throw error;
    }
    currentPageId = page.id;
    openedUpdatedAt = page.updatedAt;
    setConflicted(false);
    // 保存を待つあいだに打った分は、まだ保存していない変更として残す
    lastSavedKey = fieldsKey(fields);
    if (fieldsKey(collectFields()) === lastSavedKey) {
      autosaver.cancel();
      dirty = false;
    }
    await pages.refresh();
    pages.setActive(page.id);
    const time = new Date().toLocaleTimeString();
    if (auto) setStatus(dirty ? '未保存の変更があります' : `自動保存しました(${time})`);
    else if (!silent) setStatus(`保存しました(${time})`);
  });
}

/** ほかでの変更を、こちらの内容で上書きしてよいかを確かめる */
function confirmOverwrite() {
  const place = CHANGED_PLACE[conflictSource];
  return confirmDialog.ask({
    title: `${place}変更されています`,
    message: `このページは${place}変更されました。\nこのウィンドウの内容で上書きして保存しますか?`,
    okLabel: '上書きして保存',
    danger: true,
  });
}

/**
 * ほかのウィンドウやアプリの外でデータが変わったときに呼ばれる。
 * 一覧を作り直し、開いているページが変わっていれば合わせ直す。
 * @param {{kind: string, pageId: string|null, source: 'window'|'external'}} change
 */
async function onDataChanged({ kind, pageId, source }) {
  await pages.refresh();
  pages.setActive(currentPageId);
  if (currentPageId === null) return;
  const isCurrent = pageId === currentPageId || kind === 'trashEmptied' || kind === 'folders';
  if (!isCurrent) return;

  const page = await api.loadPage(currentPageId);
  const edited = fieldsKey(collectFields()) !== lastSavedKey;

  // 本文が変わった(または消えた)
  if (!page || kind === 'saved') {
    if (!edited) {
      await reloadCurrentPage(source);
    } else if (!page || page.updatedAt !== openedUpdatedAt) {
      // こちらにも保存していない変更がある。勝手に上書きも破棄もせず、利用者に選んでもらう
      // (updatedAt が開いたときのままなら、中身は変わっていないので何もしない)
      autosaver.cancel();
      setConflicted(true, source);
    }
    return;
  }

  // フォルダの移動・ごみ箱への出し入れ。本文はそのままで、入り先と案内だけを合わせる
  // (合わせないと、次の保存で元のフォルダへ戻してしまう)
  folders.setSelected(page.folderId);
  pages.setCurrentFolder(page.folderId);
  trashBanner.hidden = !page.trashedAt;
  if (!edited) markClean();
}

/**
 * 開いているページを保存されている内容で読み直す(このウィンドウの未保存の変更は捨てる)。
 * ページがもう無ければ編集欄を空にする。source はどこで変わったか(表示の文に使う)
 */
async function reloadCurrentPage(source = conflictSource) {
  const place = CHANGED_PLACE[source] || CHANGED_PLACE.unknown;
  const page = await api.loadPage(currentPageId);
  if (page) {
    showPage(page);
    setStatus(`${place}変更された内容を読み込みました`);
  } else {
    clearEditor();
    setStatus(`このページは${place}削除されました`);
  }
}

/**
 * 空の新規ページを開く。
 * サイドバーで選んでいるフォルダ(開いていたページのフォルダ)に入れる。
 */
async function newPage() {
  await saveCurrentPage({ silent: true });
  const folderId = pages.getCurrentFolder();
  clearEditor();
  folders.setSelected(folderId);
  search.clear();
  await pages.showPages(); // ごみ箱を見ていたときも、ページ一覧に戻す
  showEditor();
  titleInput.focus();
}

/** 編集欄を空にする(どのページも開いていない状態にする) */
function clearEditor() {
  currentPageId = null;
  titleInput.value = '';
  cover.setPage({ cover: '', subtitle: '' });
  folders.setSelected('');
  trashBanner.hidden = true;
  editor.setHTML('');
  markClean();
  pages.setActive(null); // 一覧に消したページの選択が残らないようにする
}

/**
 * 現在のページをごみ箱へ移す。
 * ごみ箱から元に戻せるので確認は出さない。ごみ箱にあるページなら完全に削除する。
 */
async function deleteCurrentPage() {
  if (currentPageId === null) return;
  if (!trashBanner.hidden) {
    await deleteForever(currentPageId);
    return;
  }
  await saveCurrentPage({ silent: true });
  await api.trashPage(currentPageId);
  clearEditor();
  await pages.refresh();
  setStatus('ごみ箱へ移しました');
}

/** ごみ箱からページを戻す。開いているページなら案内を消す */
async function restorePage(pageId) {
  await api.restorePage(pageId);
  if (pageId === currentPageId) trashBanner.hidden = true;
  await pages.refresh();
  setStatus('ページを元に戻しました');
}

/** ページを完全に削除する(確認してから) */
async function deleteForever(pageId) {
  const page = await api.loadPage(pageId);
  const title = page ? page.title : '';
  const ok = await confirmDialog.ask({
    title: 'ページを完全に削除',
    message: `「${title}」を完全に削除しますか?\nこの操作は元に戻せません。`,
    okLabel: '完全に削除',
    danger: true,
  });
  if (!ok) return;
  await api.deletePage(pageId);
  if (pageId === currentPageId) clearEditor();
  await pages.refresh();
  setStatus('');
}

/** ごみ箱を空にする(確認してから) */
async function emptyTrash() {
  const trashed = await api.listTrash();
  if (trashed.length === 0) return;
  const ok = await confirmDialog.ask({
    title: 'ごみ箱を空にする',
    message: `ごみ箱の${trashed.length}ページを完全に削除しますか?\nこの操作は元に戻せません。`,
    okLabel: '完全に削除',
    danger: true,
  });
  if (!ok) return;
  const openIsTrashed = trashed.some((p) => p.id === currentPageId);
  await api.emptyTrash();
  if (openIsTrashed) clearEditor();
  await pages.refresh();
  setStatus(`${trashed.length}ページを完全に削除しました`);
}

/**
 * タイトルだけの新規ページを作る(リンクダイアログの
 * 「新しいページを作ってリンク」から使われる)。
 */
async function createPageByTitle(title) {
  const page = await api.savePage(null, { title, html: '' });
  await pages.refresh();
  pages.setActive(currentPageId);
  return page;
}

/**
 * ウィンドウを閉じる前に保存し、閉じてよいかをメイン側に返す。
 * 保存できなければいったん閉じるのをやめ、保存せずに閉じるかを確かめる。
 */
async function closeAfterSaving() {
  autosaver.cancel();
  try {
    // 上書きの確認を出すときは、閉じるのをいったんやめてメイン側の待ち時間を止める
    // (止めないと、確認に答えるあいだに「保存が終わりませんでした」が出てしまう)
    await saveCurrentPage({ silent: true, beforeAsk: () => api.closeResult(false) });
  } catch (error) {
    if (error instanceof SaveCancelled) return; // 上書きをやめた。閉じずにこのページに残る
    api.closeResult(false); // 失敗は saveCurrentPage が画面に出している
    const ok = await confirmDialog.ask({
      title: '保存できませんでした',
      message: 'このまま閉じると、最後に保存してからの変更は失われます。\n保存せずに閉じますか?',
      okLabel: '保存せずに閉じる',
      danger: true,
    });
    if (ok) api.closeResult(true);
    return;
  }
  api.closeResult(true);
}

/** ツールバー右端に保存状態を表示する */
function setStatus(text) {
  saveStatus.textContent = text;
}

/* ---------- 画面の切り替え ---------- */

/** エディタ画面を表示する */
function showEditor() {
  mapPane.hidden = true;
  editorPane.hidden = false;
  graph.hide();
}

/** 関連マップ画面を表示する(直前に保存して最新の状態を反映する) */
async function showMap() {
  await saveCurrentPage({ silent: true });
  editorPane.hidden = true;
  mapPane.hidden = false;
  await graph.show(currentPageId);
}

/* ---------- 起動処理 ---------- */

async function main() {
  // 各モジュールを初期化し、必要なコールバックを渡す
  pages.init({
    open: openPage,
    moved: (pageId, folderId) => {
      if (pageId !== currentPageId) return;
      folders.setSelected(folderId);
      pages.setCurrentFolder(folderId);
    },
    // 開いているページの入り先がひとつ上の階層に変わっていることがあるので、
    // 保存されている入り先に合わせ直す(合わせないと、次の保存で未分類へ移ってしまう)
    folderDeleted: async () => {
      if (currentPageId === null) return;
      const page = await api.loadPage(currentPageId);
      if (page) folders.setSelected(page.folderId);
    },
    restore: restorePage,
    deleteForever,
    emptyTrash,
  });
  search.init();
  images.init();
  paste.init(); // 貼り付け・ドロップの受け口(内容を浄化してから挿入)
  cover.init(markDirty);

  // 自動保存のきっかけ。本文は文字の入力だけでなく、画像・リンクカード・目次の挿入など
  // DOM の変化をすべて拾う(中身が変わっていなければ markDirty が何もしない)
  titleInput.addEventListener('input', markDirty);
  new MutationObserver(markDirty).observe(editor.element(), {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  });

  // ウィンドウを閉じる前に保存する(メイン側が保存を頼み、結果を待ってから閉じる)
  api.onBeforeClose(closeAfterSaving);

  // ほかのウィンドウでの変更に合わせる
  api.onDataChanged(onDataChanged);
  document.getElementById('btn-conflict-reload').addEventListener('click', () => reloadCurrentPage());
  document.getElementById('btn-conflict-overwrite').addEventListener('click', () => saveCurrentPage());
  links.init({ navigate: openPage, createPage: createPageByTitle });
  graph.init(openPage); // マップのノードをクリックしたらそのページを開く
  updates.init(); // 自動アップデートの通知バー
  guide.init(); // 「?」ボタンで開く使い方ガイド
  whatsnew.init(); // 更新内容のお知らせ
  repaint.init(); // ダイアログを閉じた跡が残る環境への対策
  toc.init(); // 目次の挿入と自動更新

  // データの管理(書き出し・画像の整理)。始める前に編集中のページを保存し、
  // まだ保存されていない新規ページの内容も「使用中」として渡す
  datatools.init({
    prepare: async () => {
      await saveCurrentPage({ silent: true });
      const fields = collectFields();
      return [fields.html, fields.cover];
    },
  });

  // ツールバー: 書式ボタン(data-cmd属性で共通処理)
  for (const btn of document.querySelectorAll('#toolbar button[data-cmd]')) {
    btn.addEventListener('click', () => editor.format(btn.dataset.cmd));
  }

  // ツールバー: 保存・削除・新規
  document.getElementById('btn-save').addEventListener('click', () => saveCurrentPage());
  document.getElementById('btn-delete').addEventListener('click', deleteCurrentPage);
  document.getElementById('btn-new-page').addEventListener('click', newPage);

  // ごみ箱にあるページの案内
  document.getElementById('btn-banner-restore').addEventListener('click', () =>
    restorePage(currentPageId)
  );
  document.getElementById('btn-banner-delete').addEventListener('click', () =>
    deleteForever(currentPageId)
  );

  // 画面切り替え
  document.getElementById('btn-map').addEventListener('click', showMap);
  document.getElementById('btn-map-close').addEventListener('click', showEditor);

  // キーボードショートカット: Ctrl+S 保存 / Ctrl+K リンク
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    // ダイアログを開いている間は本文の操作をしない
    if (document.querySelector('dialog[open]')) return;
    // CapsLockやShiftで大文字になっても効くように小文字にそろえる
    const key = String(e.key).toLowerCase();
    if (key === 's') {
      e.preventDefault();
      saveCurrentPage();
    } else if (key === 'k' && mapPane.hidden) {
      // マップ表示中は本文を編集していないので何もしない
      e.preventDefault();
      links.openDialog();
    }
  });

  // 「新しいウィンドウで開く」で作られたウィンドウなら、指定されたページを開く。
  // ほかのウィンドウですでにお知らせやガイドを出しているので、ここでは出さない
  await pages.refresh();
  const requestedId = new URLSearchParams(location.search).get('page');
  if (requestedId && (await openPage(requestedId))) return;

  // 最後に編集したページを開く。
  // まだ1つも無ければ(初回起動)、使い方ガイドを出す
  const all = await api.listPages();
  if (all.length > 0) await openPage(all[0].id);

  // 更新直後なら変更点をお知らせする
  const showedNotes = await whatsnew.showIfUpdated();

  // メモが1つも無ければ使い方ガイドを出す
  // (更新のお知らせを出したときは重ならないよう見送る)
  if (all.length === 0) {
    if (!showedNotes) guide.open();
    titleInput.focus();
  }
}

main();

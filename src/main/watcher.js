/**
 * watcher.js — アプリの外でのデータの変更に気づく
 *
 * 責務:
 *   - pages フォルダと folders.json を見張り、アプリの外
 *     (Claude のナレッジのスクリプトなど)で書き換えられたら、すべてのウィンドウに知らせる
 *
 * 知らせの形は、別のウィンドウで保存したときと同じ 'data:changed' なので、
 * 画面側は同じ流れで一覧を作り直し、開いているページを読み直す(または案内を出す)。
 * このアプリ自身が書いた変更は storage.isOwnChange で見分けて知らせない。
 */
const { BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

/** 書き込みが落ち着くまで待つ時間(1回の保存で通知が何度も来るため、まとめる) */
const SETTLE_MS = 300;

/** ページのファイル名(<ID>.json)。一時ファイル(.tmp)などは見ない */
const PAGE_FILE = /^([a-zA-Z0-9_-]+)\.json$/;

/** ファイルごとの「落ち着くのを待つ」タイマー */
const timers = new Map();

/**
 * 見張りを始める(起動時に1回だけ呼ぶ)。
 * 始められなくてもアプリは使えるので、ログに残して続ける
 * (外での変更に気づけないだけで、保存時の確認(savePageIfUnchanged)は効く)。
 */
function start(storage) {
  const dataDir = storage.getDataDir();
  const pagesDir = path.join(dataDir, 'pages');

  watch(pagesDir, (name) => {
    const match = PAGE_FILE.exec(name);
    if (!match) return;
    const pageId = match[1];
    const file = path.join(pagesDir, name);
    later(file, () => {
      if (storage.isOwnChange(file)) return;
      const kind = fs.existsSync(file) ? 'saved' : 'deleted';
      broadcast({ kind, pageId, source: 'external' });
    });
  });

  watch(dataDir, (name) => {
    if (name !== 'folders.json') return;
    const file = path.join(dataDir, name);
    later(file, () => {
      if (storage.isOwnChange(file)) return;
      broadcast({ kind: 'folders', pageId: null, source: 'external' });
    });
  });
}

/** フォルダを見張る。変わったファイルの名前を onChange に渡す */
function watch(dir, onChange) {
  try {
    const watcher = fs.watch(dir, (_event, name) => {
      if (name) onChange(String(name));
    });
    watcher.on('error', (error) => {
      console.warn(`[watcher] 見張りが止まりました: ${dir}`, error.message);
    });
  } catch (error) {
    console.warn(`[watcher] 見張りを始められませんでした: ${dir}`, error.message);
  }
}

/** 同じファイルへの通知が続くあいだは待ち、落ち着いてから1回だけ action を実行する */
function later(file, action) {
  clearTimeout(timers.get(file));
  timers.set(
    file,
    setTimeout(() => {
      timers.delete(file);
      action();
    }, SETTLE_MS)
  );
}

/** すべてのウィンドウに「データが変わった」と知らせる */
function broadcast(change) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('data:changed', change);
  }
}

module.exports = { start };

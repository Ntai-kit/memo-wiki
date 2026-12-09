/**
 * windows.js — ウィンドウの生成と防御
 *
 * 責務:
 *   - アプリの画面(ウィンドウ)を作る。最初のウィンドウも、
 *     「新しいウィンドウで開く」で増やすウィンドウも、ここで同じ設定で作る
 *   - ウィンドウが外部ページに化けないよう防御を固める
 *   - ほかのウィンドウへ「データが変わった」と知らせる
 *
 * 開くページを指定するときは、画面ファイルの URL に ?page=<ID> を付けて渡す。
 * 画面側(app.js)はそれを読んで、そのページを開く。
 */
const { BrowserWindow, shell } = require('electron');
const path = require('path');
const closeguard = require('./closeguard');

/** ページIDとして受け付ける形(storage が作る UUID は英数字とハイフンだけ) */
const PAGE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

/** 新しいウィンドウを前のウィンドウから少しずらす量(重なって見分けがつかなくならないように) */
const CASCADE_OFFSET = 32;

/** ページIDとして正しい形か */
function isPageId(value) {
  return typeof value === 'string' && PAGE_ID_PATTERN.test(value);
}

/**
 * ウィンドウを作る(作ったウィンドウを返す)。
 * @param {object}  [options]
 * @param {string}  [options.pageId] 最初に開くページのID。無ければ最後に編集したページを開く
 * @param {BrowserWindow} [options.from] 開くきっかけになったウィンドウ(少しずらした位置に出す)
 */
function createWindow({ pageId, from } = {}) {
  const bounds = { width: 1200, height: 800 };
  if (from && !from.isDestroyed()) {
    const base = from.getBounds();
    Object.assign(bounds, {
      x: base.x + CASCADE_OFFSET,
      y: base.y + CASCADE_OFFSET,
      width: base.width,
      height: base.height,
    });
  }

  const win = new BrowserWindow({
    ...bounds,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true, // 画面側のJSとpreloadを分離する
      nodeIntegration: false, // 画面側からNode.jsを使えなくする
      sandbox: true, // 画面側のプロセスをOSレベルで隔離する
    },
  });

  hardenWindow(win);
  closeguard.guard(win); // 閉じる前に編集中のページを保存させる

  // 開くページの指定は、形を確かめてから渡す(おかしな値は無視して普通に開く)
  const query = isPageId(pageId) ? { page: pageId } : undefined;
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query });
  return win;
}

/**
 * 指定したページを新しいウィンドウで開く。
 * ページIDの形が正しくなければ何もしない。
 */
function openPageInNewWindow(pageId, from) {
  if (!isPageId(pageId)) return;
  createWindow({ pageId, from });
}

/**
 * ほかのウィンドウへ「データが変わった」と知らせる。
 * 変えたウィンドウ自身は結果を知っているので送らない。
 * @param {Electron.WebContents} sender 変更したウィンドウ
 * @param {object} change 何が変わったか({ kind, pageId })
 */
function notifyOthers(sender, change) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents === sender) continue;
    win.webContents.send('data:changed', change);
  }
}

/**
 * ウィンドウの防御を固める。
 *
 * このアプリは本文にWebページの埋め込み(iframe)やリンクを持てるため、
 * 万一不正なページを読み込んでも被害が出ないよう、
 * 「アプリの画面が別のページに化ける」経路をすべて塞いでおく。
 */
function hardenWindow(win) {
  // 1. アプリ画面そのものが外部ページへ遷移するのを禁止する
  //    (画面が乗っ取られると preload 経由でファイル操作される恐れがあるため)
  //    自分の画面ファイル(file://)への移動だけを許す
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });

  // 2. 新しいウィンドウ(target=_blank など)はアプリ内で開かせず、
  //    http(s) のときだけ既定ブラウザに渡す。
  //    (メモを別ウィンドウで開くときは、この経路ではなく openPageInNewWindow を使う)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // 3. <webview> の埋め込みを禁止する(iframeより権限が強いため)
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  // 4. 権限要求(カメラ・マイク・位置情報など)はすべて拒否する。
  //    メモアプリに必要な権限は無い
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  // 5. 不具合を調べるときのために、開発者ツールだけ開けるようにしておく
  //    (メニューバーを消してあるため、代わりのキー操作を用意する)
  win.webContents.on('before-input-event', (_event, input) => {
    const isToggleDevTools =
      input.control && input.shift && String(input.key).toLowerCase() === 'i';
    if (isToggleDevTools) win.webContents.toggleDevTools();
  });
}

module.exports = { createWindow, openPageInNewWindow, notifyOthers, isPageId };

/**
 * updater.js — 自動アップデート(GitHub Releases経由)
 *
 * 責務:
 *   - 新しいバージョンが公開されていないか確認する
 *   - 見つかったら裏でダウンロードし、準備ができたら画面に知らせる
 *   - ユーザーが「再起動して更新」を押したらインストールして再起動する
 *
 * 更新ファイルの置き場所は package.json の build.publish で指定する。
 * ビルド時に electron-builder が app-update.yml を埋め込むので、
 * このモジュール側で置き場所を書く必要はない。
 *
 * 開発中(npm start)は更新の仕組みが無効になる。
 * ビルドした実行ファイルからの起動時だけ動作する。
 */
const { app, BrowserWindow } = require('electron');
const { autoUpdater } = require('electron-updater');

/** 起動後に最初の確認をするまでの待ち時間(起動直後の重い処理を避ける) */
const FIRST_CHECK_DELAY_MS = 5000;
/** 2回目以降の確認間隔(6時間) */
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * 初期化。アプリ起動後に1回だけ呼ぶ。
 * 状況はそのとき開いているすべてのウィンドウに知らせる
 * (最初のウィンドウを閉じても、ほかのウィンドウで更新を受け取れるように)。
 */
function init() {
  // 見つかったら自動でダウンロードし、終了時に自動で適用する。
  // (ユーザーが「今すぐ再起動」を押せば、待たずに適用できる)
  // 終了時の適用も画面を出さずに行われる。
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => notify({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => notify({ state: 'none' }));
  autoUpdater.on('update-available', (info) =>
    notify({ state: 'available', version: info.version })
  );
  autoUpdater.on('download-progress', (progress) =>
    notify({ state: 'progress', percent: Math.round(progress.percent) })
  );
  autoUpdater.on('update-downloaded', (info) =>
    notify({ state: 'ready', version: info.version })
  );
  autoUpdater.on('error', (error) => notify({ state: 'error', message: String(error) }));

  // 起動直後に1回、その後は一定間隔で確認する
  setTimeout(check, FIRST_CHECK_DELAY_MS);
  setInterval(check, CHECK_INTERVAL_MS);
}

/**
 * 更新を確認する。
 * 開発中は app-update.yml が無く必ず失敗するので、何もしない。
 */
async function check() {
  if (!app.isPackaged) {
    notify({ state: 'disabled' });
    return;
  }
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    // ネットワークが繋がらない等。次回の確認に任せればよいので落とさない
    notify({ state: 'error', message: String(error) });
  }
}

/**
 * ダウンロード済みの更新を適用してアプリを再起動する。
 *
 * 引数の意味:
 *   第1引数 true … セットアップ画面を出さずに静かに適用する
 *   第2引数 true … 適用後にアプリを自動で起動し直す
 *
 * インストーラは初回インストール時には確認画面を出す設定にしてあるが
 * (誤って入れてしまうのを防ぐため)、更新の適用はここで静かに実行するので
 * 利用者の操作は「再起動して更新」を押すことだけで済む。
 */
function install() {
  if (!app.isPackaged) return;
  autoUpdater.quitAndInstall(true, true);
}

/** 開いているすべてのウィンドウに更新の状況を伝える */
function notify(status) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('update:status', status);
  }
}

module.exports = { init, check, install };

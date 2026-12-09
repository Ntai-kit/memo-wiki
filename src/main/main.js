/**
 * main.js — アプリのエントリポイント
 *
 * 責務:
 *   - アプリの起動と最初のウィンドウの生成(ウィンドウの作り方は windows.js)
 *   - 各モジュール(storage / ipc / protocol)の初期化
 *
 * 機能そのものの実装は storage.js(ファイル入出力)と
 * ipc.js(レンダラーとの通信)に分割してある。
 */
const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

const storage = require('./storage');
const ipc = require('./ipc');
const protocol = require('./protocol');
const backup = require('./backup');
const updater = require('./updater');
const whatsnew = require('./whatsnew');
const closeguard = require('./closeguard');
const windows = require('./windows');
const watcher = require('./watcher');

// データ保存先を「%APPDATA%/memo-wiki」に固定する。
// (npm start での開発時と、ビルドした実行ファイルとで
//  保存先がずれてメモが見えなくなるのを防ぐ)
app.setPath('userData', path.join(app.getPath('appData'), 'memo-wiki'));

// "memo://" スキームの事前登録(app.ready より前に必要)
protocol.registerScheme();

/** ごみ箱の古いページを消す処理を、起動後に繰り返す間隔(6時間) */
const PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** ごみ箱の古いページを消す。失敗してもアプリは止めない */
function purgeOldTrash() {
  try {
    const count = storage.purgeOldTrash();
    if (count > 0) console.log(`[trash] ${storage.TRASH_DAYS}日たったページを${count}件削除しました`);
  } catch (error) {
    console.warn('[trash] ごみ箱の整理に失敗しました', error.message);
  }
}

// 既定のメニューバー(File / Edit / View / Window / Help)を消す。
// このアプリの操作はすべて画面内のボタンで行うため不要である。
Menu.setApplicationMenu(null);

app.whenReady().then(() => {
  // 「前回のバージョン」を先に読み取る
  // (backup がその記録を書き換える前に読む必要がある)
  whatsnew.init(app.getPath('userData'));

  // アップデート後の初回起動ならデータを丸ごとバックアップする
  backup.runIfVersionChanged(app.getPath('userData'), app.getVersion());

  storage.init(app.getPath('userData')); // 保存先フォルダの準備
  purgeOldTrash(); // ごみ箱に入れてから30日たったページを完全に削除
  setInterval(purgeOldTrash, PURGE_INTERVAL_MS); // 開いたままでも日をまたげば消えるように
  protocol.registerHandler(storage);     // memo:// で画像を配信
  watcher.start(storage);                // アプリの外でのデータの変更に気づく
  ipc.register(storage, updater, whatsnew, windows); // IPCハンドラの登録
  closeguard.register(); // 閉じる前の保存の返事を受け取る口
  windows.createWindow();                // 最初のウィンドウ
  updater.init();                        // 自動アップデート開始

  // macOS: Dockクリックでウィンドウを再生成
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) windows.createWindow();
  });
});

// macOS以外: 全ウィンドウが閉じたら終了
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

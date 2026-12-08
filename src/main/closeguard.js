/**
 * closeguard.js — ウィンドウを閉じる前に、編集中のページを保存させる
 *
 * 流れ:
 *   1. ウィンドウを閉じる操作を受けたら、いったん閉じるのを止め、画面側に保存を頼む
 *      ('window:before-close')
 *   2. 画面側は保存して、閉じてよいかを返す('window:close-result')。
 *      true なら閉じ、false なら閉じない(保存できなかったときは、画面側が利用者に確かめる)
 *   3. CLOSE_WAIT_MS たっても返事が無ければ(画面が固まった・落ちたなど)、
 *      保存せずに閉じるかを利用者に確かめる
 *
 * 自動アップデートの「再起動して更新」もウィンドウを閉じるので、同じ流れで保存してから閉じる。
 */
const { dialog, ipcMain } = require('electron');

/** 画面側の保存を待つ時間(ミリ秒) */
const CLOSE_WAIT_MS = 3000;

/** ウィンドウ(の webContents)ごとの「返事を受け取ったときの処理」 */
const resultHandlers = new WeakMap();

/** 画面側からの返事を受け取る口を登録する(起動時に1回だけ呼ぶ) */
function register() {
  ipcMain.handle('window:close-result', (event, close) => {
    const handler = resultHandlers.get(event.sender);
    if (handler) handler(close === true);
  });
}

/** ウィンドウを閉じる前に保存させるようにする */
function guard(win) {
  let allowClose = false;
  let timer = null;

  const closeNow = () => {
    allowClose = true;
    if (!win.isDestroyed()) win.close();
  };

  resultHandlers.set(win.webContents, (close) => {
    clearTimeout(timer);
    timer = null;
    if (close) closeNow();
  });

  win.on('close', (event) => {
    if (allowClose) return;
    event.preventDefault();
    if (timer !== null) return; // すでに保存を待っている

    timer = setTimeout(async () => {
      timer = null;
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Memo Wiki',
        message: '保存が終わりませんでした',
        detail: 'このまま閉じると、最後に保存してからの変更は失われます。保存せずに閉じますか?',
        buttons: ['閉じない', '保存せずに閉じる'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (response === 1) closeNow();
    }, CLOSE_WAIT_MS);
    win.webContents.send('window:before-close');
  });
}

module.exports = { register, guard };

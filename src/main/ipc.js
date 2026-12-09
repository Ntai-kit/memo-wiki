/**
 * ipc.js — レンダラーとの通信(IPCハンドラ)
 *
 * 責務:
 *   - レンダラーから呼ばれる各チャンネルを storage の関数に橋渡しする
 *
 * チャンネル名は "対象:操作" の形式で統一する。
 * 新しい機能を追加するときは、ここにハンドラを1行追加し、
 * preload.js に対応するAPIを1行追加すればよい。
 */
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const metadata = require('./metadata');
const cleanup = require('./cleanup');
const exporter = require('./exporter');

function register(storage, updater, whatsnew, windows) {
  /**
   * データを変える操作を登録する。
   * 変えたあと、ほかのウィンドウへ「変わった」と知らせ、一覧や開いているページを合わせ直させる。
   * pageIdOf … 結果と引数から、変わったページのIDを取り出す(ページ以外の変更なら省略)
   */
  const handleChange = (channel, kind, action, pageIdOf = () => null) => {
    ipcMain.handle(channel, (event, ...args) => {
      const result = action(...args);
      windows.notifyOthers(event.sender, { kind, pageId: pageIdOf(result, args), source: 'window' });
      return result;
    });
  };
  const firstArg = (_result, args) => args[0];

  // ページ操作
  ipcMain.handle('pages:list', () => storage.listPages());
  ipcMain.handle('pages:load', (_e, id) => storage.loadPage(id));
  handleChange('pages:save', 'saved', (id, fields) => storage.savePage(id, fields), (page) => page.id);
  // 開いたあとにほかで変わっていなければ保存する。変わっていたら { conflict: true } を返す
  handleChange(
    'pages:saveIfUnchanged',
    'saved',
    (id, fields, baseUpdatedAt) => storage.savePageIfUnchanged(id, fields, baseUpdatedAt),
    (result) => result.page?.id ?? null
  );
  handleChange('pages:delete', 'deleted', (id) => storage.deletePage(id), firstArg);
  handleChange('pages:move', 'moved', (id, folderId) => storage.movePage(id, folderId), firstArg);

  // ごみ箱
  ipcMain.handle('trash:list', () => storage.listTrash());
  handleChange('trash:put', 'trashed', (id) => storage.trashPage(id), firstArg);
  handleChange('trash:restore', 'restored', (id) => storage.restorePage(id), firstArg);
  handleChange('trash:empty', 'trashEmptied', () => storage.emptyTrash());
  ipcMain.handle('trash:days', () => storage.TRASH_DAYS);

  // フォルダ
  ipcMain.handle('folders:list', () => storage.listFolders());
  handleChange('folders:create', 'folders', (name, parentId) => storage.createFolder(name, parentId));
  handleChange('folders:move', 'folders', (id, parentId) => storage.moveFolder(id, parentId));
  handleChange('folders:rename', 'folders', (id, name) => storage.renameFolder(id, name));
  handleChange('folders:delete', 'folders', (id) => storage.deleteFolder(id));
  ipcMain.handle('pages:search', (_e, query) => storage.searchPages(query));
  ipcMain.handle('pages:graph', () => storage.buildGraph());

  // 画像の保存
  ipcMain.handle('images:save', (_e, data, ext) => storage.saveImage(data, ext));

  // リンクカード用のメタデータ取得
  ipcMain.handle('meta:fetch', (_e, url) => metadata.fetchMetadata(url));

  // サムネイル画像を取ってきて、こちらに保存する。
  // 保存してしまえば、あとから見るときに相手のサーバーへ通信しない。
  // 取得できなければ null を返す(呼び出し側は画像なしで続ける)。
  ipcMain.handle('images:download', async (_e, url) => {
    const image = await metadata.fetchImage(url);
    return image ? storage.saveImage(image.data, image.ext) : null;
  });

  // 使っていない画像の整理。extraTexts は保存前の編集中の本文など(使用中として扱う)
  ipcMain.handle('images:findUnused', (_e, extraTexts) => {
    const files = cleanup.findUnusedImages(storage, extraTexts);
    return { count: files.length, bytes: files.reduce((sum, f) => sum + f.size, 0) };
  });
  ipcMain.handle('images:trashUnused', (_e, extraTexts) =>
    cleanup.trashUnusedImages(storage, extraTexts)
  );

  // メモの書き出し。書き出し先のフォルダを選んでもらい、終わったらそのフォルダを開く。
  // 選ぶのをやめたときは null を返す。
  ipcMain.handle('data:export', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const choice = await dialog.showOpenDialog(win, {
      title: 'メモの書き出し先を選ぶ',
      buttonLabel: 'ここに書き出す',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (choice.canceled || choice.filePaths.length === 0) return null;
    const result = exporter.exportAll(storage, choice.filePaths[0]);
    shell.openPath(result.path);
    return result;
  });

  // アプリのバージョン(画面下部の表示に使う)
  ipcMain.handle('app:version', () => app.getVersion());

  // 更新内容の表示に使う「前回のバージョン」
  ipcMain.handle('whatsnew:previous', () => whatsnew.getPreviousVersion());
  ipcMain.handle('whatsnew:markSeen', () => whatsnew.markSeen(app.getVersion()));

  // 自動アップデート
  ipcMain.handle('update:check', () => updater.check());
  ipcMain.handle('update:install', () => updater.install());

  // ウィンドウの再描画を要求する。
  // ダイアログを閉じたあと、その部分が描き直されずに残ってしまう環境があるため、
  // 画面側から明示的に「描き直して」と伝えられるようにしておく。
  ipcMain.handle('window:repaint', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.webContents.invalidate();
  });

  // メモを新しいウィンドウで開く(ページ一覧やリンクの中クリック)
  ipcMain.handle('window:openPage', (event, pageId) => {
    windows.openPageInNewWindow(pageId, BrowserWindow.fromWebContents(event.sender));
  });

  // ページ一覧やリンクの右クリックメニュー。Windows 標準のメニューを、押した場所に出す
  ipcMain.handle('menu:page', (event, pageId) => {
    if (!windows.isPageId(pageId)) return;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    Menu.buildFromTemplate([
      {
        label: '新しいウィンドウで開く',
        click: () => windows.openPageInNewWindow(pageId, win),
      },
    ]).popup({ window: win });
  });

  // 外部リンクはOSの既定ブラウザで開く
  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
}

module.exports = { register };

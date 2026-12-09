/**
 * api.js — メインプロセスAPIの薄いラッパー
 *
 * preload.js が公開した window.memoAPI をモジュールとして
 * 再エクスポートする。他のモジュールは window を直接触らず
 * 必ずここを経由する(将来の差し替え・テストを容易にするため)。
 */
const api = window.memoAPI;

export const listPages = () => api.listPages();
export const loadPage = (id) => api.loadPage(id);
export const savePage = (id, fields) => api.savePage(id, fields);
export const savePageIfUnchanged = (id, fields, baseUpdatedAt) =>
  api.savePageIfUnchanged(id, fields, baseUpdatedAt);
export const deletePage = (id) => api.deletePage(id);
export const movePage = (id, folderId) => api.movePage(id, folderId);
export const searchPages = (query) => api.searchPages(query);
export const buildGraph = () => api.buildGraph();

// ごみ箱
export const listTrash = () => api.listTrash();
export const trashPage = (id) => api.trashPage(id);
export const restorePage = (id) => api.restorePage(id);
export const emptyTrash = () => api.emptyTrash();
export const trashDays = () => api.trashDays();

// フォルダ
export const listFolders = () => api.listFolders();
export const createFolder = (name, parentId) => api.createFolder(name, parentId);
export const moveFolder = (id, parentId) => api.moveFolder(id, parentId);
export const renameFolder = (id, name) => api.renameFolder(id, name);
export const deleteFolder = (id) => api.deleteFolder(id);
export const saveImage = (data, ext) => api.saveImage(data, ext);
export const downloadImage = (url) => api.downloadImage(url);
export const fetchMetadata = (url) => api.fetchMetadata(url);
export const openExternal = (url) => api.openExternal(url);

// 複数のウィンドウ
export const openPageInNewWindow = (pageId) => api.openPageInNewWindow(pageId);
export const showPageMenu = (pageId) => api.showPageMenu(pageId);
export const onDataChanged = (callback) => api.onDataChanged(callback);

// データの管理(画像の整理・書き出し)
export const findUnusedImages = (extraTexts) => api.findUnusedImages(extraTexts);
export const trashUnusedImages = (extraTexts) => api.trashUnusedImages(extraTexts);
export const exportData = () => api.exportData();

// ウィンドウの再描画(ダイアログを閉じた跡が残る環境への対策)
export const repaintWindow = () => api.repaintWindow();

// ウィンドウを閉じる前の保存
export const onBeforeClose = (callback) => api.onBeforeClose(callback);
export const closeResult = (close) => api.closeResult(close);

// アプリのバージョン
export const getVersion = () => api.getVersion();

// 更新内容の表示
export const previousVersion = () => api.previousVersion();
export const markVersionSeen = () => api.markVersionSeen();

// 自動アップデート
export const checkForUpdates = () => api.checkForUpdates();
export const installUpdate = () => api.installUpdate();
export const onUpdateStatus = (callback) => api.onUpdateStatus(callback);

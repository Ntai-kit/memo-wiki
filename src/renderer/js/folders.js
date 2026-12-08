/**
 * folders.js — 開いているページの入り先と、フォルダの名前入力ダイアログ
 *
 * 責務:
 *   - 開いているページがどのフォルダに入るかを覚えておく(保存するときに使う)
 *   - フォルダの名前を入力してもらうダイアログを出す
 *
 * Electron では window.prompt が使えないため、名前の入力は専用のダイアログで受け取る。
 * フォルダそのものの作成・削除と、ページの移動(ドラッグ)は pages.js が行う。
 */
import * as api from './api.js';

/** 開いているページの入り先のフォルダID(未分類なら '') */
let selected = '';
const dialog = document.getElementById('folder-dialog');
const dialogTitle = document.getElementById('folder-dialog-title');
const nameInput = document.getElementById('folder-name');
const okBtn = document.getElementById('btn-folder-ok');
const cancelBtn = document.getElementById('btn-folder-cancel');

/** フォルダの一覧を読み直して返す */
export async function refresh() {
  const list = await api.listFolders();
  // 入り先のフォルダが消えていれば未分類になる
  if (!list.some((f) => f.id === selected)) selected = '';
  return list;
}

/** 開いているページの入り先のフォルダID(未分類なら '') */
export function getSelected() {
  return selected;
}

/** 開いているページの入り先を指定のフォルダにする */
export function setSelected(folderId) {
  selected = folderId || '';
}

/**
 * フォルダの名前を入力してもらう。
 * やめたとき、または空のときは null を返す。
 * @param {{title: string, okLabel: string, initial?: string}} options
 * @returns {Promise<string|null>}
 */
export function askName({ title, okLabel, initial = '' }) {
  if (dialog.open) return Promise.resolve(null);
  dialogTitle.textContent = title;
  okBtn.textContent = okLabel;
  nameInput.value = initial;

  return new Promise((resolve) => {
    const finish = (value) => {
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      nameInput.removeEventListener('keydown', onKey);
      dialog.removeEventListener('close', onClose);
      if (dialog.open) dialog.close();
      resolve(value);
    };
    const onOk = () => finish(nameInput.value.trim() || null);
    const onCancel = () => finish(null);
    const onClose = () => finish(null); // Esc で閉じたとき
    const onKey = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        onOk();
      }
    };
    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    nameInput.addEventListener('keydown', onKey);
    dialog.addEventListener('close', onClose);

    dialog.showModal();
    nameInput.select();
  });
}

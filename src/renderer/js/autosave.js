/**
 * autosave.js — 自動保存のための部品
 *
 * 責務:
 *   - 保存を1件ずつ順に行う(自動保存と Ctrl+S が重なっても同時に書き込まない)
 *   - 打つ手が止まってから一定時間たったら処理を呼ぶ(止まるたびに数え直す)
 *   - 編集内容を比べるための文字列を作る(前回保存した内容と同じなら保存しない)
 *
 * いつ保存するか・何を保存するかは app.js が決める。ここは画面に触らないので、
 * 画面が無くても単体テストできる。
 */

/** 打つ手が止まってから自動保存するまでの時間(ミリ秒) */
export const AUTOSAVE_DELAY_MS = 1500;

/**
 * 処理を1件ずつ順に行う入れ物を作る。
 * run に渡した処理は、前の処理が終わって(失敗しても)から始まる。
 * run は渡した処理の結果をそのまま返す(失敗なら失敗を返す)。
 */
export function createSerialQueue() {
  let last = Promise.resolve();
  return {
    run(task) {
      const result = last.then(() => task());
      // 前の処理が失敗しても次の処理は行う(失敗そのものは result を受け取った側が扱う)
      last = result.then(
        () => undefined,
        () => undefined
      );
      return result;
    },
  };
}

/**
 * 既定の時計。関数で包んでおく。{ setTimeout } のまま timers.setTimeout(...) と呼ぶと this が
 * window でなくなり、Electron の画面側(Chromium)では「Illegal invocation」で失敗するため。
 */
const defaultTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (id) => clearTimeout(id),
};

/**
 * 呼ばれるたびに待ち時間を数え直し、最後に呼ばれてから delay ミリ秒たったら fn を呼ぶ。
 * timers はテストで時計を差し替えるためのもの。
 * @param {() => void} fn
 * @param {number} delay
 */
export function createDebouncer(fn, delay, timers = defaultTimers) {
  let timer = null;
  return {
    /** 待ち時間を数え直す */
    schedule() {
      if (timer !== null) timers.clearTimeout(timer);
      timer = timers.setTimeout(() => {
        timer = null;
        fn();
      }, delay);
    },
    /** 待っている呼び出しを取り消す */
    cancel() {
      if (timer !== null) timers.clearTimeout(timer);
      timer = null;
    },
    /** 待っている呼び出しがあるか */
    pending() {
      return timer !== null;
    },
  };
}

/**
 * 編集内容を比べるための文字列。項目の並びを固定して、同じ内容なら同じ文字列になるようにする。
 * 入り先のフォルダは比べない。フォルダの移動はその場で保存され、更新日時も変えないため
 * (比べると、ページを移しただけで自動保存が走り、更新日時が変わってしまう)。
 * @param {{title: string, subtitle: string, cover: string, html: string}} fields
 */
export function fieldsKey(fields) {
  return JSON.stringify([fields.title, fields.subtitle, fields.cover, fields.html]);
}

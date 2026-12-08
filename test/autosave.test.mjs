/**
 * autosave.test.mjs — 自動保存のための部品
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSerialQueue, createDebouncer, fieldsKey } from '../src/renderer/js/autosave.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('処理は前の処理が終わってから始まる', async () => {
  const queue = createSerialQueue();
  const log = [];
  const slow = queue.run(async () => {
    log.push('slow start');
    await wait(20);
    log.push('slow end');
  });
  const fast = queue.run(async () => log.push('fast'));
  await Promise.all([slow, fast]);
  assert.deepEqual(log, ['slow start', 'slow end', 'fast']);
});

test('前の処理が失敗しても次の処理は行い、失敗は呼んだ側に返る', async () => {
  const queue = createSerialQueue();
  const failed = queue.run(async () => {
    throw new Error('書けない');
  });
  const next = queue.run(async () => 'ok');
  await assert.rejects(failed, /書けない/);
  assert.equal(await next, 'ok');
});

/** setTimeout を手で進められる時計 */
function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
        }
      }
    },
  };
}

test('最後に呼ばれてから待ち時間がたったら1回だけ呼ぶ', () => {
  const clock = fakeTimers();
  let calls = 0;
  const d = createDebouncer(() => calls++, 1500, clock);
  d.schedule();
  clock.advance(1000);
  d.schedule(); // 打ち続けているあいだは数え直す
  clock.advance(1000);
  assert.equal(calls, 0);
  assert.equal(d.pending(), true);
  clock.advance(500);
  assert.equal(calls, 1);
  assert.equal(d.pending(), false);
});

test('既定の時計は、ブラウザのように this を確かめる setTimeout でも動く', async () => {
  // Electron の画面側(Chromium)では、window 以外を this にして setTimeout を呼ぶと
  // 「Illegal invocation」になる。その振る舞いをまねた setTimeout に差し替えて確かめる
  const original = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
  const strict = (fn) =>
    function (...args) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return fn(...args);
    };
  globalThis.setTimeout = strict(original.setTimeout);
  globalThis.clearTimeout = strict(original.clearTimeout);
  try {
    let calls = 0;
    const d = createDebouncer(() => calls++, 5);
    d.schedule();
    d.schedule();
    await wait(30);
    assert.equal(calls, 1);
  } finally {
    globalThis.setTimeout = original.setTimeout;
    globalThis.clearTimeout = original.clearTimeout;
  }
});

test('取り消すと呼ばない', () => {
  const clock = fakeTimers();
  let calls = 0;
  const d = createDebouncer(() => calls++, 1500, clock);
  d.schedule();
  d.cancel();
  clock.advance(5000);
  assert.equal(calls, 0);
  assert.equal(d.pending(), false);
});

test('編集内容が同じなら同じ文字列、どこか違えば違う文字列になる', () => {
  const base = { title: 'a', subtitle: 'b', cover: '', html: '<p>x</p>', folderId: '' };
  assert.equal(fieldsKey(base), fieldsKey({ ...base }));
  assert.equal(fieldsKey(base), fieldsKey({ html: '<p>x</p>', folderId: '', cover: '', subtitle: 'b', title: 'a' }));
  for (const key of ['title', 'subtitle', 'cover', 'html']) {
    assert.notEqual(fieldsKey(base), fieldsKey({ ...base, [key]: `${base[key]}!` }), key);
  }
});

test('入り先のフォルダが変わっただけなら同じ文字列になる(移動では自動保存しない)', () => {
  const base = { title: 'a', subtitle: '', cover: '', html: '', folderId: '' };
  assert.equal(fieldsKey(base), fieldsKey({ ...base, folderId: 'f1' }));
});

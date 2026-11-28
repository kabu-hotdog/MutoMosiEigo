const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/slot-reels');

const sevensIn = stops => R.visibleLines(stops).slice(0, 3).flat().filter(s => s === '7').length;
// visibleLines の 0..2 は 中・上・下 の行 = 9マス

test('各リール20コマ・全絵柄', () => {
  for (const strip of R.STRIPS) { assert.equal(strip.length, 20); for (const s of R.SYMBOLS) assert.ok(strip.includes(s)); }
});

for (const k of ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss']) {
  test(`stopsFor(${k}) は5ラインで ${k} だけが成立`, () => {
    const lines = new Set();
    for (let i = 0; i < 600; i++) {
      const s = R.stopsFor(k, Math.random);
      const j = R.judge(s);
      assert.equal(j.koyaku, k);
      if (k !== 'cherry' && k !== 'miss') lines.add(j.line);
      if (k !== 'cherry') assert.ok(R.visibleLines(s).every(l => l[0] !== '🍒'), 'チェリー以外は左にチェリーなし');
    }
    if (k !== 'cherry' && k !== 'miss') assert.ok(lines.size >= 3, `${k} が色々なラインに揃う (${[...lines]})`);
  });
}

test('チェリーは左リールの上中下どこにでも止まる', () => {
  const rows = new Set();
  for (let i = 0; i < 600; i++) {
    const s = R.stopsFor('cherry', Math.random);
    const v = R.visibleLines(s);
    [0, 1, 2].forEach(r => { if (v[r][0] === '🍒') rows.add(r); });
  }
  assert.equal(rows.size, 3);
});

for (const n of [0, 1, 2, 3]) {
  test(`sevens=${n}: 9マスの7がちょうど${n}個（miss/replay/bell）`, () => {
    for (const k of ['miss', 'replay', 'bell']) for (let i = 0; i < 300; i++) {
      const s = R.stopsFor(k, Math.random, { sevens: n });
      assert.equal(sevensIn(s), n);
      assert.equal(R.judge(s).koyaku, k);
    }
  });
}

test('sevenLine: 7-7-7 がラインに揃う', () => {
  for (let i = 0; i < 300; i++) {
    const s = R.stopsFor('miss', Math.random, { sevens: 3, sevenLine: true });
    assert.equal(R.judge(s).koyaku, 'seven');
  }
});

test('bellStops: hit はベル、miss はハズレ、左中は共通', () => {
  for (let i = 0; i < 400; i++) {
    const b = R.bellStops(Math.random, { sevens: i % 3 });
    assert.equal(R.judge(b.hit).koyaku, 'bell');
    assert.equal(R.judge(b.miss).koyaku, 'miss');
    assert.deepEqual(b.hit.slice(0, 2), b.miss.slice(0, 2));
    assert.equal(sevensIn(b.hit), i % 3); assert.equal(sevensIn(b.miss), i % 3);
  }
});

test('不明な小役は即例外', () => { assert.throws(() => R.stopsFor('none', Math.random)); });

test('chance は 7-7-BAR なので 7 は最低2個（sevens<2 は 2 に丸める・3 はそのまま）', () => {
  for (const n of [0, 1, 2, 3]) for (let i = 0; i < 100; i++) {
    const s = R.stopsFor('chance', Math.random, { sevens: n });
    assert.equal(R.judge(s).koyaku, 'chance');
    assert.equal(sevensIn(s), Math.max(2, n));
  }
});

test('bellNext: どの押し順でも、最後のリールで hit=ベル／miss=ハズレが作れる（7の個数も守る）', () => {
  const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (let n = 0; n <= 3; n++) for (const order of ORDERS) for (let t = 0; t < 40; t++) {
    const fixed = [null, null, null];
    fixed[order[0]] = R.bellNext(fixed, order[0], Math.random, { sevens: n });
    fixed[order[1]] = R.bellNext(fixed, order[1], Math.random, { sevens: n });
    assert.equal(typeof fixed[order[0]], 'number');
    const last = R.bellNext(fixed, order[2], Math.random, { sevens: n });
    const hit = fixed.slice(), miss = fixed.slice();
    hit[order[2]] = last.hit; miss[order[2]] = last.miss;
    assert.equal(R.judge(hit).koyaku, 'bell', `n=${n} order=${order}`);
    assert.equal(R.judge(miss).koyaku, 'miss', `n=${n} order=${order}`);
    assert.equal(sevensIn(hit), n); assert.equal(sevensIn(miss), n);
  }
});

test('bellNext: 止まっているリールを渡すと例外', () => {
  assert.throws(() => R.bellNext([3, null, null], 0, Math.random));
});

test('reachStops: リーチ目（7-BAR-7 / BAR-7-BAR がどこかのラインに見える）。judge は小役そのまま（並びは役にならない）', () => {
  for (const k of ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss']) {
    for (let t = 0; t < 50; t++) {
      const r = R.reachStops(k, Math.random);
      if (['replay', 'cherry', 'miss'].includes(k)) assert.ok(r, k + ' のリーチ目がない');
      if (!r) continue;
      assert.equal(R.judge(r.stops).koyaku, k, k + ' ' + JSON.stringify(r));
      const line = R.visibleLines(r.stops)[r.line].join('-');
      assert.equal(line, r.pattern);
      assert.ok(R.REACH.map(p => p.join('-')).includes(r.pattern));
      assert.deepEqual(R.reachLine(r.stops), { line: r.line, pattern: r.pattern });
    }
  }
  assert.equal(R.reachStops('nope', Math.random), null);
});

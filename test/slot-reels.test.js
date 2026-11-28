const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/slot-reels');

test('各リールは20コマで、全絵柄を含む', () => {
  for (const strip of R.STRIPS) {
    assert.equal(strip.length, 20);
    for (const s of R.SYMBOLS) assert.ok(strip.includes(s), `${s} がない`);
  }
});

for (const k of ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss']) {
  test(`stopsFor(${k}) の出目は classify で ${k} に戻る`, () => {
    for (let i = 0; i < 500; i++) {
      const stops = R.stopsFor(k, Math.random);
      assert.equal(stops.length, 3);
      stops.forEach((p, j) => assert.ok(p >= 0 && p < R.STRIPS[j].length));
      assert.equal(R.classify(R.lineOf(stops)), k);
    }
  });
}

test('classify: 7・7・7 や BAR 揃いはどの小役でもない（ハズレ形にも使わない）', () => {
  assert.equal(R.classify(['7', '7', '7']), 'none');
  assert.equal(R.classify(['BAR', 'BAR', 'BAR']), 'none');
});

for (const k of ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss']) {
  test(`stopsFor(${k}) は上下段・斜めに揃って見える形を出さない`, () => {
    for (let i = 0; i < 500; i++) {
      const stops = R.stopsFor(k, Math.random);
      const lines = R.visibleLines(stops);
      assert.equal(lines.length, 5);
      assert.deepEqual(lines[0], R.lineOf(stops));
      assert.equal(R.classify(lines[0]), k);
      lines.slice(1).forEach((l) => {
        assert.ok(!(l[0] === l[1] && l[1] === l[2]), `揃って見える ${l}`);
        assert.ok(!(l[0] === '7' && l[1] === '7' && l[2] === 'BAR'), `チャンス目に見える ${l}`);
      });
      if (k !== 'cherry') {
        const left = [-1, 0, 1].map((d) => R.STRIPS[0][(stops[0] + d + 20) % 20]);
        assert.ok(!left.includes('🍒'), `左リールに🍒 ${left}`);
      }
      const m = lines[0];
      if (!['replay', 'bell', 'watermelon'].includes(k)) assert.ok(!(m[0] === m[1] && m[1] === m[2]));
    }
  });
}

test('stopsFor: 未知の小役は即座に例外', () => {
  assert.throws(() => R.stopsFor('none', Math.random));
});

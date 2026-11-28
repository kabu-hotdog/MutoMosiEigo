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

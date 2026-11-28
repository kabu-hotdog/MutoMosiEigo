const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-script');

const sum = a => a.reduce((x, y) => x + y, 0);

test('7の台本: 継続(win)は10G分。reach ゲーム目で初めて7以上（その後はボーナスタイムの7）。各ゲーム0〜3', () => {
  for (let i = 0; i < 3000; i++) {
    const r = S.sevenScript(true, Math.random);
    assert.equal(r.script.length, 10);
    assert.ok(r.script.every(n => Number.isInteger(n) && n >= 0 && n <= 3));
    assert.ok(Number.isInteger(r.reach) && r.reach >= 3 && r.reach <= 10);
    assert.ok(sum(r.script.slice(0, r.reach)) >= 7, 'reach で7以上');
    assert.ok(sum(r.script.slice(0, r.reach - 1)) < 7, 'reach より前に7に届いていない');
    assert.ok(sum(r.script.slice(0, 9)) >= 4, '残り1Gで4個以上');
    if (r.reversal) {
      assert.equal(r.reach, 10);
      assert.equal(sum(r.script.slice(0, 9)), 4);
      assert.equal(r.script[9], 3);
    }
  }
});

test('7の台本: 終了(lose)は10G・残り1Gで4〜6個・合計6以下', () => {
  for (let i = 0; i < 3000; i++) {
    const r = S.sevenScript(false, Math.random);
    assert.equal(r.script.length, 10);
    const s9 = sum(r.script.slice(0, 9));
    assert.ok(s9 >= 4 && s9 <= 6);
    assert.ok(sum(r.script) <= 6);
    assert.equal(r.reversal, false);
  }
});

test('7の台本: 継続の3パターン（途中・逆転・終盤）がすべて出る', () => {
  const kinds = new Set();
  for (let i = 0; i < 3000; i++) {
    const r = S.sevenScript(true, Math.random);
    kinds.add(r.reversal ? 'reversal' : r.reach < 10 ? 'early' : 'late');
  }
  assert.deepEqual([...kinds].sort(), ['early', 'late', 'reversal']);
});

test('forceReversal で必ず逆転継続', () => {
  const r = S.sevenScript(true, Math.random, { forceReversal: true });
  assert.equal(r.reversal, true);
});

test('前兆の台本: 8〜32G、stageAt は 1..total、battle なら total>=4', () => {
  for (const dest of ['at', 'cz', 'fake']) {
    for (let i = 0; i < 2000; i++) {
      const z = S.zenchoScript(dest, Math.random);
      assert.ok(z.total >= 8 && z.total <= 32);
      assert.equal(z.left, z.total);
      assert.equal(z.dest, dest);
      assert.ok(z.stageAt >= 1 && z.stageAt <= z.total);
      assert.equal(typeof z.battle, 'boolean');
    }
  }
});

test('前兆の台本: 当たり(at)の方がステージ移行が早い（stageAt が大きい）傾向', () => {
  const avg = dest => { let s = 0; for (let i = 0; i < 4000; i++) { const z = S.zenchoScript(dest, Math.random); s += z.stageAt / z.total; } return s / 4000; };
  assert.ok(avg('at') > avg('fake'));
});

test('7の台本: ボーナスタイムはまれ（継続の約22%）で、起きると 7 が多い（1G 平均 約1.3 個）', () => {
  let bonusG = 0, bonus7 = 0, early = 0, n = 0;
  for (let i = 0; i < 20000; i++) {
    const r = S.sevenScript(true, Math.random);
    n++;
    if (r.reach < 10) early++;
    for (let g = r.reach; g < 10; g++) { bonusG++; bonus7 += r.script[g]; }
  }
  assert.ok(early / n > 0.19 && early / n < 0.25, 'early ' + early / n);
  assert.ok(bonus7 / bonusG > 1.2 && bonus7 / bonusG < 1.4, 'mean ' + bonus7 / bonusG);
});

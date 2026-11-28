const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../js/slot-suggest');

const MIN = { ge2: 2, gold: 4, rainbow: 6 };
const TMIN = { bronze: 2, silver: 3, gold: 4, kirin: 5, rainbow: 6 };

test('終了画面は設定に合わないものを出さない', () => {
  for (let s = 1; s <= 6; s++) for (let i = 0; i < 3000; i++) {
    const e = G.endScreen(s, Math.random);
    assert.ok(['default', 'odd', 'even', 'ge2', 'gold', 'rainbow'].includes(e));
    if (MIN[e]) assert.ok(s >= MIN[e], `設定${s}で${e}`);
  }
});

test('奇数示唆は奇数設定で、偶数示唆は偶数設定で出やすい', () => {
  const rate = (s, k) => { let n = 0; for (let i = 0; i < 20000; i++) if (G.endScreen(s, Math.random) === k) n++; return n / 20000; };
  assert.ok(rate(1, 'odd') > rate(2, 'odd'));
  assert.ok(rate(2, 'even') > rate(1, 'even'));
});

test('トロフィーは設定に合わないものを出さず、設定1では出ない', () => {
  for (let s = 1; s <= 6; s++) for (let i = 0; i < 5000; i++) {
    const t = G.trophy(s, Math.random);
    if (t === null) continue;
    assert.ok(TMIN[t] && s >= TMIN[t], `設定${s}で${t}`);
  }
  for (let i = 0; i < 5000; i++) assert.equal(G.trophy(1, Math.random), null);
});

test('トロフィーの出現率は 設定2〜6 で 5〜10%', () => {
  let n = 0; const N = 40000;
  for (let i = 0; i < N; i++) if (G.trophy(4, Math.random)) n++;
  assert.ok(n / N > 0.05 && n / N < 0.10);
});

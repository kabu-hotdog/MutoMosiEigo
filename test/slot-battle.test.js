const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/slot-battle');

function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const KOYAKU = ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss'];
const ORDER = ['stop1', 'stop2', 'stop3'];

// 1 回のバトル（games ゲーム）を回して、各ゲームの結果を返す
function run(rng, { enemy, games, win, heat, koyakus }) {
  let bs = B.start(enemy, rng);
  const out = [];
  for (let g = 0; g < games; g++) {
    const koyaku = koyakus ? koyakus[g % koyakus.length] : KOYAKU[Math.floor(rng() * KOYAKU.length)];
    const h = heat != null ? heat : Math.floor(rng() * 5);
    const r = B.turn(bs, { win, gamesLeftIncludingThis: games - g, koyaku, heat: h }, rng);
    out.push({ r, before: bs, koyaku });
    bs = r.next;
  }
  return out;
}
const allEx = r => ORDER.flatMap(t => r.exchanges[t].map(e => Object.assign({ at: t }, e))).concat(r.after.map(e => Object.assign({ at: 'after' }, e)));

test('start: 敵の強さで最大 HP が変わる', () => {
  const rng = seeded(1);
  assert.deepEqual([1, 2, 3].map(e => B.start(e, rng).enMax), [60, 100, 140]);
  const s = B.start(3, rng);
  assert.equal(s.me, 100); assert.equal(s.meMax, 100); assert.equal(s.en, 140);
});

test('HP は減るだけ・攻撃ごとの hp が合う・連続攻撃のダメージの合計 = 減った量', () => {
  const rng = seeded(2);
  for (let i = 0; i < 3000; i++) {
    const games = 3 + Math.floor(rng() * 4), win = rng() < 0.5;
    const bat = run(rng, { enemy: 1 + (i % 3), games, win });
    for (const { r, before } of bat) {
      let me = before.me, en = before.en;
      for (const e of allEx(r)) {
        const sum = e.hits.reduce((a, b) => a + b, 0);
        e.hits.forEach(h => assert.ok(Number.isInteger(h) && h >= 1, 'hit ' + h));
        if (e.kind === 'combo') assert.ok(e.hits.length >= 2 && e.hits.length <= 5 || sum < 2, JSON.stringify(e));
        if (e.kind === 'dodge' || e.kind === 'guard') assert.equal(sum, 0);
        if (e.who === 'me') en -= sum; else me -= sum;
        assert.deepEqual(e.hp, { me, en });
        assert.ok(e.hp.me <= before.me && e.hp.en <= before.en);
      }
      assert.equal(r.next.me, me); assert.equal(r.next.en, en);
    }
  }
});

test('KO はちょうど最後のゲーム（全停止後）: 勝ち = 敵 0、負け = こちら 0。勝つ側は残り、それより前に KO しない', () => {
  const rng = seeded(3);
  for (let i = 0; i < 4000; i++) {
    const games = 3 + Math.floor(rng() * 4), win = rng() < 0.5;
    const bat = run(rng, { enemy: 1 + (i % 3), games, win });
    bat.forEach(({ r }, g) => {
      const last = g === games - 1;
      for (const t of ORDER) for (const e of r.exchanges[t]) assert.ok(e.hp.me > 0 && e.hp.en > 0, 'stop で 0');
      if (!last) { assert.equal(r.ko, null); assert.equal(r.after.length, 0); assert.ok(r.next.me > 0 && r.next.en > 0); }
      else {
        assert.equal(r.ko, win ? 'enemy' : 'me');
        assert.equal(r.after.length, 1);
        assert.equal(r.after[0].who, win ? 'me' : 'enemy');
        if (win) { assert.equal(r.next.en, 0); assert.ok(r.next.me > 0); } else { assert.equal(r.next.me, 0); assert.ok(r.next.en > 0); }
      }
    });
  }
});

test('小役で第3停止が決まる: レア = こちらの会心/連続、リプレイ = 回避、ベル = こちらの攻撃、ハズレ = 敵の攻撃', () => {
  const rng = seeded(4);
  for (const k of KOYAKU) for (let i = 0; i < 400; i++) {
    let bs = B.start(2, rng);
    const r = B.turn(bs, { win: rng() < 0.5, gamesLeftIncludingThis: 3, koyaku: k, heat: 2 }, rng);
    assert.equal(r.exchanges.stop1[0].who, 'me'); assert.equal(r.exchanges.stop2[0].who, 'enemy');
    const e = r.exchanges.stop3[0];
    if (['cherry', 'watermelon', 'chance'].includes(k)) { assert.equal(e.who, 'me'); assert.ok(['crit', 'combo', 'hit', 'guard'].includes(e.kind)); }
    if (k === 'replay') { assert.equal(e.who, 'enemy'); assert.equal(e.kind, 'dodge'); }
    if (k === 'bell') assert.equal(e.who, 'me');
    if (k === 'miss') assert.equal(e.who, 'enemy');
  }
});

test('途中のゲームでもちゃんと削れる（平らにならない）。展開はいろいろ（じわじわ・瀕死から逆転・押していたのに逆転される）', () => {
  const rng = seeded(5);
  let comebackLow = 0, chokeLead = 0, N = 2000;
  const arcs = { true: {}, false: {} };
  for (let i = 0; i < N; i++) {
    const win = i % 2 === 0, games = 5;
    const bat = run(rng, { enemy: 2, games, win, heat: 2 });
    const pre = bat[games - 1].before;              // 最後のゲームの前
    arcs[win][pre.arc] = (arcs[win][pre.arc] || 0) + 1;
    // 最後のゲームの前までに、負ける側は半分以上削れている（KO の分を最後に残しすぎない）こと（じわじわ・逆転される）
    if (pre.arc !== 'comeback') assert.ok((win ? pre.en / pre.enMax : pre.me / pre.meMax) < 0.6, JSON.stringify(pre));
    // 1 ゲーム目から両方とも何か減る
    const g1 = bat[0].r.next;
    assert.ok(g1.me + g1.en < 200, 'game1 flat');
    if (win && pre.arc === 'comeback' && pre.me <= 30) comebackLow++;
    if (!win && pre.arc === 'choke' && pre.en / pre.enMax < pre.me / pre.meMax) chokeLead++;
  }
  assert.ok(arcs.true.steady > 350 && arcs.true.comeback > 350, JSON.stringify(arcs));
  assert.ok(arcs.false.steady > 350 && arcs.false.choke > 350, JSON.stringify(arcs));
  assert.ok(comebackLow > 250, 'comeback ' + comebackLow);
  assert.ok(chokeLead > 250, 'choke ' + chokeLead);
});

test('熱さの目安: 熱いほど途中の敵の HP は少なく、こちらの HP は多い（勝敗は同じ割合でも）', () => {
  const rng = seeded(6);
  const mean = heat => {
    let me = 0, en = 0, N = 3000;
    for (let i = 0; i < N; i++) {
      const bat = run(rng, { enemy: 2, games: 4, win: i % 2 === 0, heat });
      const mid = bat[2].r.next;                    // 3 ゲーム目の後（最後の手前）
      me += mid.me; en += mid.en;
    }
    return { me: me / N, en: en / N };
  };
  const m = [0, 2, 4].map(mean);
  assert.ok(m[0].en > m[1].en && m[1].en > m[2].en, JSON.stringify(m));
  assert.ok(m[0].me < m[1].me && m[1].me < m[2].me, JSON.stringify(m));
});

test('ゲーム数がいくつでも（1〜8）KO は最後', () => {
  const rng = seeded(7);
  for (let games = 1; games <= 8; games++) for (let i = 0; i < 300; i++) {
    const win = rng() < 0.5;
    const bat = run(rng, { enemy: 1 + (i % 3), games, win });
    const last = bat[games - 1].r;
    assert.equal(last.ko, win ? 'enemy' : 'me');
    for (let g = 0; g < games - 1; g++) assert.equal(bat[g].r.ko, null);
  }
});

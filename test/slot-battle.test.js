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
const RARE = ['cherry', 'watermelon', 'chance'];
// 実機に近い小役の出方（レア役は少なめ）
const REAL = [['replay', 25], ['bell', 25], ['cherry', 4], ['watermelon', 3], ['chance', 3], ['miss', 40]];
function pickReal(rng) { let r = rng() * 100; for (const [k, w] of REAL) { if (r < w) return k; r -= w; } return 'miss'; }
const ORDER = ['stop1', 'stop2', 'stop3'];
const sum = a => a.reduce((x, y) => x + y, 0);

// 1 回のバトル（games ゲーム）を回して、各ゲームの結果を返す
function run(rng, { enemy, games, win, heat, koyakus, real }) {
  let bs = B.start(enemy, rng);
  const out = [];
  for (let g = 0; g < games; g++) {
    const koyaku = koyakus ? koyakus[g % koyakus.length] : real ? pickReal(rng) : KOYAKU[Math.floor(rng() * KOYAKU.length)];
    const h = heat != null ? heat : Math.floor(rng() * 6);
    const r = B.turn(bs, { win, gamesLeftIncludingThis: games - g, koyaku, heat: h }, rng);
    out.push({ r, before: bs, koyaku });
    bs = r.next;
  }
  return out;
}
const stopsEx = r => ORDER.flatMap(t => r.exchanges[t].map(e => Object.assign({ at: t }, e)));
const allEx = r => stopsEx(r).concat(r.after.map(e => Object.assign({ at: 'after' }, e)));

test('start: 敵の強さで最大 HP が変わる', () => {
  const rng = seeded(1);
  assert.deepEqual([1, 2, 3].map(e => B.start(e, rng).enMax), [60, 100, 140]);
  const s = B.start(3, rng);
  assert.equal(s.me, 100); assert.equal(s.meMax, 100); assert.equal(s.en, 140);
});

test('HP は減るだけ・攻撃ごとの hp が合う（停止の攻撃は hits の合計 = 減った量、決着の一撃はオーバーキルあり・0 で止まる）', () => {
  const rng = seeded(2);
  for (let i = 0; i < 1500; i++) {
    const games = 3 + Math.floor(rng() * 4), win = rng() < 0.5;
    const bat = run(rng, { enemy: 1 + (i % 3), games, win });
    for (const { r, before } of bat) {
      let me = before.me, en = before.en;
      for (const e of allEx(r)) {
        const s = sum(e.hits);
        e.hits.forEach(h => assert.ok(Number.isInteger(h) && h >= 1, 'hit ' + h));
        if (e.kind === 'combo') assert.ok(e.hits.length >= 2 && e.hits.length <= 5, JSON.stringify(e));
        if (e.kind === 'dodge' || e.kind === 'guard' || e.kind === 'phantom') assert.equal(s, 0);
        if (e.kind === 'phantom') { assert.equal(e.at, 'stop3'); assert.equal(e.who, 'enemy'); assert.equal(e.dealt, 0); }
        if (e.at === 'after') assert.ok(e.dealt <= s, 'KO の一撃は残り HP 以上');
        else assert.equal(e.dealt, s);
        if (e.who === 'enemy') me = Math.max(0, me - e.dealt); else en = Math.max(0, en - e.dealt);
        assert.deepEqual(e.hp, { me, en });
      }
      assert.equal(r.next.me, me); assert.equal(r.next.en, en);
      assert.ok(r.next.me <= before.me && r.next.en <= before.en);
    }
  }
});

test('KO はちょうど最後のゲーム（全停止後）: 勝ち = 敵 0、負け = こちら 0。勝つ側は残り、それより前に 0 にならない（長さ 3〜6・敵 1〜3）', () => {
  const rng = seeded(3);
  for (let games = 3; games <= 6; games++) for (const win of [true, false]) for (let i = 0; i < 300; i++) {
    const bat = run(rng, { enemy: 1 + (i % 3), games, win });
    bat.forEach(({ r }, g) => {
      const last = g === games - 1;
      for (const e of stopsEx(r)) assert.ok(e.hp.me > 0 && e.hp.en > 0, 'stop で 0');
      if (!last) { assert.equal(r.ko, null); assert.equal(r.after.length, 0); assert.ok(r.next.me > 0 && r.next.en > 0); }
      else {
        assert.equal(r.ko, win ? 'enemy' : 'me');
        assert.equal(r.after.length, 1);
        assert.equal(r.after[0].who, win ? 'me' : 'enemy');
        assert.ok(['crit', 'combo'].includes(r.after[0].kind));
        if (win) { assert.equal(r.next.en, 0); assert.ok(r.next.me > 0); } else { assert.equal(r.next.me, 0); assert.ok(r.next.en > 0); }
      }
    });
  }
});

test('ゲーム数がいくつでも（1〜8）KO は最後', () => {
  const rng = seeded(7);
  for (let games = 1; games <= 8; games++) for (let i = 0; i < 150; i++) {
    const win = rng() < 0.5;
    const bat = run(rng, { enemy: 1 + (i % 3), games, win });
    const last = bat[games - 1].r;
    assert.equal(last.ko, win ? 'enemy' : 'me');
    assert.equal(win ? last.next.en : last.next.me, 0);
    assert.ok((win ? last.next.me : last.next.en) > 0);
    for (let g = 0; g < games - 1; g++) assert.equal(bat[g].r.ko, null);
  }
});

test('小役で第3停止が決まる: レア = こちらの会心/連続、リプレイ = 回避、ベル = こちらの攻撃、ハズレ = 敵の攻撃', () => {
  const rng = seeded(4);
  for (const k of KOYAKU) for (const L of [1, 3]) for (let i = 0; i < 200; i++) {
    const bs = B.start(1 + (i % 3), rng);
    const r = B.turn(bs, { win: rng() < 0.5, gamesLeftIncludingThis: L, koyaku: k, heat: 2 }, rng);
    assert.equal(r.exchanges.stop1[0].who, 'me'); assert.equal(r.exchanges.stop2[0].who, 'enemy');
    const e = r.exchanges.stop3[0];
    const s3 = r.exchanges.stop3;
    const ok = (x, kind) => x.kind === kind || (r.fallback && x.kind === 'guard');
    if (k === 'cherry') { assert.equal(s3.length, 1); assert.equal(e.who, 'me'); assert.ok(ok(e, 'counter'), e.kind); }
    if (k === 'watermelon') {
      assert.equal(s3.length, 1); assert.equal(e.who, 'me'); assert.ok(ok(e, 'magic'), e.kind);
      if (e.kind === 'magic') { assert.equal(e.hits.length, 1); assert.ok(['fire', 'ice', 'thunder'].includes(e.element)); }
    }
    if (k === 'chance') {
      assert.equal(s3.length, 2);
      assert.equal(s3[0].who, 'ally'); assert.equal(s3[0].ally, true); assert.ok(ok(s3[0], 'ally'), s3[0].kind);
      if (s3[0].kind === 'ally') assert.ok(s3[0].hits.length >= 2 && s3[0].hits.length <= 4);
      assert.equal(s3[1].who, 'me'); assert.ok(ok(s3[1], 'hit'), s3[1].kind);
    } else assert.equal(s3.length, 1);
    if (!['cherry', 'watermelon', 'chance'].includes(k)) for (const x of s3) assert.ok(!['counter', 'magic', 'ally'].includes(x.kind));
    if (e.kind !== 'magic') assert.equal(e.element, undefined);
    if (k === 'replay') { assert.equal(e.who, 'enemy'); assert.equal(e.kind, 'dodge'); assert.equal(e.hits.length, 0); }
    if (k === 'bell') assert.equal(e.who, 'me');
    if (k === 'miss') { assert.equal(e.who, 'enemy'); assert.ok(e.kind !== 'dodge'); }
    if (k !== 'miss') assert.ok(e.kind !== 'phantom', 'phantom はハズレの第3停止だけ');
    for (const t of ['stop1', 'stop2']) assert.ok(r.exchanges[t][0].kind !== 'phantom');
  }
});

test('同じ乱数・同じ状態なら同じ展開（決定的）', () => {
  for (let s = 0; s < 50; s++) {
    const a = run(seeded(100 + s), { enemy: 1 + (s % 3), games: 3 + (s % 4), win: s % 2 === 0 });
    const b = run(seeded(100 + s), { enemy: 1 + (s % 3), games: 3 + (s % 4), win: s % 2 === 0 });
    assert.deepEqual(a.map(x => x.r), b.map(x => x.r));
  }
  // 途中の bs（JSON にして保存した状態）から続けても同じ
  const rng1 = seeded(9), rng2 = seeded(9);
  const bs1 = JSON.parse(JSON.stringify(B.turn(B.start(2, rng1), { win: true, gamesLeftIncludingThis: 4, koyaku: 'bell', heat: 2 }, rng1).next));
  const bs2 = B.turn(B.start(2, rng2), { win: true, gamesLeftIncludingThis: 4, koyaku: 'bell', heat: 2 }, rng2).next;
  assert.deepEqual(B.turn(bs1, { win: true, gamesLeftIncludingThis: 3, koyaku: 'miss', heat: 3 }, rng1),
                   B.turn(bs2, { win: true, gamesLeftIncludingThis: 3, koyaku: 'miss', heat: 3 }, rng2));
});

test('ダメージは自然な乱数: 1 打ごとのばらつきが大きい・決着の一撃は残り HP ぴったりではなく乱数のまま（たいていオーバーキル）', () => {
  const rng = seeded(5);
  const perHit = [], firstHits = [];
  let kos = 0, overkill = 0, exact = 0, turns = 0, fallback = 0;
  for (let i = 0; i < 1500; i++) {
    const bat = run(rng, { enemy: 1 + (i % 3), games: 3 + (i % 4), win: i % 2 === 0, real: true });
    for (const { r } of bat) {
      turns++; if (r.fallback) fallback++;
      for (const e of stopsEx(r)) for (const h of e.hits) perHit.push(h / (e.who === 'enemy' ? r.next.meMax : r.next.enMax));
      const s1 = r.exchanges.stop1[0];
      if (s1.kind === 'hit') firstHits.push(s1.hits[0]);
      if (r.after.length) {
        kos++;
        const a = r.after[0], s = sum(a.hits);
        if (s > a.dealt) overkill++;
        if (s === a.dealt) exact++;
      }
    }
  }
  const cv = xs => { const m = sum(xs) / xs.length; return Math.sqrt(sum(xs.map(x => (x - m) * (x - m))) / xs.length) / m; };
  assert.ok(cv(perHit) > 0.2, 'cv ' + cv(perHit));
  assert.ok(cv(firstHits) > 0.2, 'cv(stop1 hit) ' + cv(firstHits));
  assert.ok(new Set(firstHits).size > 10, 'いろいろな値');
  assert.ok(overkill / kos > 0.6, 'overkill ' + overkill / kos);
  assert.ok(exact / kos < 0.2, 'exact ' + exact / kos);
  assert.ok(fallback / turns < 0.02, 'fallback ' + fallback / turns);
});

test('流れは乱数から: 勝ちでも決着前はこちらが不利なとき、負けでもこちらが押していたときがある。毎回同じ形ではない', () => {
  const rng = seeded(6);
  let behindWin = 0, aheadLose = 0, N = 1000;
  const lossFrac = [];
  for (let i = 0; i < N; i++) {
    const win = i % 2 === 0, games = 3 + (i % 4);
    const bat = run(rng, { enemy: 1 + (i % 3), games, win, real: true });
    const pre = bat[games - 1].before;               // 決着ゲームの前
    const meF = pre.me / pre.meMax, enF = pre.en / pre.enMax;
    if (win && meF < enF) behindWin++;
    if (!win && meF > enF) aheadLose++;
    lossFrac.push(win ? enF : meF);
    const g1 = bat[0].r.next;
    assert.ok(g1.me < 100 || g1.en < g1.enMax, '1 ゲーム目から何か減る');
  }
  assert.ok(behindWin > 0.05 * N / 2, 'behindWin ' + behindWin);
  assert.ok(aheadLose > 0.05 * N / 2, 'aheadLose ' + aheadLose);
  // 決着前の負ける側の残り HP はばらつく（いつも同じ所まで削る台本ではない）
  const m = sum(lossFrac) / N, sd = Math.sqrt(sum(lossFrac.map(x => (x - m) * (x - m))) / N);
  assert.ok(sd > 0.07, 'sd ' + sd);
});

test('熱さの目安: 熱いほど途中の敵の HP は少なく、こちらの HP は多い（ただし控えめ）', () => {
  const rng = seeded(8);
  const mean = heat => {
    let me = 0, en = 0, N = 1500;
    for (let i = 0; i < N; i++) {
      const bat = run(rng, { enemy: 2, games: 4, win: i % 2 === 0, heat, real: true });
      const mid = bat[2].r.next;                    // 3 ゲーム目の後（決着の手前）
      me += mid.me; en += mid.en;
    }
    return { me: me / N, en: en / N };
  };
  const m = [0, 5].map(mean);
  assert.ok(m[0].en > m[1].en, JSON.stringify(m));
  assert.ok(m[0].me < m[1].me, JSON.stringify(m));
  assert.ok(m[0].en - m[1].en < 25 && m[1].me - m[0].me < 25, '控えめ ' + JSON.stringify(m));
});

test('すり抜け（phantom）: ハズレの第3停止だけ。勝つバトルで約 30%、負けるバトルで約 5%', () => {
  const rng = seeded(10);
  const rate = { true: [0, 0], false: [0, 0] };
  for (let i = 0; i < 3000; i++) {
    const win = i % 2 === 0;
    const bat = run(rng, { enemy: 1 + (i % 3), games: 3 + (i % 4), win, real: true });
    for (const { r, koyaku } of bat) {
      for (const e of allEx(r)) if (e.kind === 'phantom') assert.ok(koyaku === 'miss' && e.at === 'stop3' && e.who === 'enemy' && e.hits.length === 0);
      if (koyaku === 'miss') { rate[win][1]++; if (r.exchanges.stop3[0].kind === 'phantom') rate[win][0]++; }
    }
  }
  const w = rate.true[0] / rate.true[1], l = rate.false[0] / rate.false[1];
  assert.ok(w > 0.2 && w < 0.45, 'win ' + w);
  assert.ok(l < 0.12, 'lose ' + l);
  assert.ok(w > 2.5 * l, JSON.stringify({ w, l }));
});

test('レア役の攻防: 反撃・魔法・仲間はどれも敵だけが受ける（こちらは減らない）・dealt と hp が合う・決着前に 0 にならない', () => {
  const rng = seeded(11);
  const tot = { cherry: [], watermelon: [], chance: [], bell: [] }, elems = new Set();
  for (let i = 0; i < 2000; i++) {
    const games = 3 + (i % 4), win = i % 2 === 0;
    const koyakus = Array.from({ length: games }, () => ['cherry', 'watermelon', 'chance', 'bell', 'miss', 'replay'][Math.floor(rng() * 6)]);
    const bat = run(rng, { enemy: 1 + (i % 3), games, win, koyakus });
    bat.forEach(({ r, before, koyaku }, g) => {
      let me = before.me, en = before.en;
      for (const t of ['stop1', 'stop2']) for (const e of r.exchanges[t]) { if (e.who === 'enemy') me -= e.dealt; else en -= e.dealt; }
      const s3 = r.exchanges.stop3, meBefore3 = me;
      for (const e of s3) {
        assert.equal(e.dealt, sum(e.hits));
        if (e.who === 'enemy') me -= e.dealt; else en -= e.dealt;
        assert.deepEqual(e.hp, { me, en });
        assert.ok(e.hp.me > 0 && e.hp.en > 0, '決着前に 0');
        if (e.element) elems.add(e.element);
      }
      if (['cherry', 'watermelon', 'chance'].includes(koyaku)) {
        assert.equal(me, meBefore3, 'レア役の第3停止でこちらは減らない');
        if (!r.fallback) tot[koyaku].push((sum(s3.map(e => e.dealt))) / r.next.enMax);
      }
      if (koyaku === 'bell' && s3[0].kind === 'hit') tot.bell.push(s3[0].dealt / r.next.enMax);
      if (g < games - 1) assert.equal(r.ko, null);
    });
  }
  const avg = xs => sum(xs) / xs.length;
  assert.deepEqual([...elems].sort(), ['fire', 'ice', 'thunder']);
  // 魔法・仲間は普通の攻撃より大きい（平均）。ばらつきもある
  assert.ok(avg(tot.watermelon) > 1.4 * avg(tot.bell), JSON.stringify({ m: avg(tot.watermelon), b: avg(tot.bell) }));
  assert.ok(avg(tot.chance) > 1.4 * avg(tot.bell), JSON.stringify({ a: avg(tot.chance), b: avg(tot.bell) }));
  assert.ok(avg(tot.cherry) > 0);
  assert.ok(new Set(tot.watermelon.map(x => x.toFixed(3))).size > 10);
});

test('single: 1 ゲーム決戦。停止の攻防の後の after で KO・勝つ側は残る・決定的', () => {
  const rng = seeded(12);
  for (let i = 0; i < 1500; i++) {
    const win = i % 2 === 0, k = KOYAKU[i % 6], enemy = 1 + (i % 3);
    const r = B.single(enemy, win, k, i % 6, rng);
    for (const e of stopsEx(r)) assert.ok(e.hp.me > 0 && e.hp.en > 0);
    assert.equal(r.ko, win ? 'enemy' : 'me');
    assert.equal(r.after.length, 1);
    assert.equal(r.after[0].who, win ? 'me' : 'enemy');
    if (win) { assert.equal(r.next.en, 0); assert.ok(r.next.me > 0); } else { assert.equal(r.next.me, 0); assert.ok(r.next.en > 0); }
    assert.equal(r.next.enMax, B.EN_MAX[enemy]);
  }
  assert.deepEqual(B.single(2, true, 'chance', 3, seeded(5)), B.single(2, true, 'chance', 3, seeded(5)));
});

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
    // 第1停止 = こちら（仲間が代わりのこともある）、第2停止 = 敵（反撃タイプの仲間が跳ね返すこともある）
    assert.ok(['me', 'ally'].includes(r.exchanges.stop1[0].who));
    const s2 = r.exchanges.stop2[0];
    assert.ok(s2.who === 'enemy' || (s2.who === 'ally' && s2.kind === 'counter'), JSON.stringify(s2));
    const e = r.exchanges.stop3[0];
    const s3 = r.exchanges.stop3;
    const ok = (x, kind) => x.kind === kind || (r.fallback && x.kind === 'guard');
    if (k === 'cherry') { assert.equal(s3.length, 1); assert.equal(e.who, 'me'); assert.ok(ok(e, 'counter'), e.kind); }
    if (k === 'watermelon') {
      assert.equal(s3.length, 1); assert.equal(e.who, 'me'); assert.ok(ok(e, 'magic'), e.kind);
      if (e.kind === 'magic') { assert.equal(e.hits.length, 1); assert.ok(['fire', 'ice', 'thunder'].includes(e.element)); }
    }
    if (k === 'chance') {
      // チャンス目 = 仲間が駆けつけて連携攻撃（仲間全員 → こちら）
      assert.ok(r.joins.some(j => j.at === 'stop3'));
      assert.equal(s3.length, r.allies.length + 1);
      s3.slice(0, -1).forEach((x, i) => {
        assert.equal(x.who, 'ally'); assert.equal(x.ally, true); assert.equal(x.allyIndex, i); assert.equal(x.link, true);
        assert.ok(ok(x, 'ally'), x.kind);
        if (x.kind === 'ally' && !x.special) assert.ok(x.hits.length >= 2 && x.hits.length <= 3);
      });
      const me = s3[s3.length - 1];
      assert.equal(me.who, 'me'); assert.equal(me.link, true); assert.ok(ok(me, 'hit') || me.special, me.kind);
    } else assert.equal(s3.length, 1);
    if (!['cherry', 'watermelon', 'chance'].includes(k)) for (const x of s3) if (x.who !== 'ally') assert.ok(!['counter', 'magic', 'ally'].includes(x.kind));
    if (e.kind !== 'magic') assert.equal(e.element, undefined);
    if (k === 'replay') { assert.equal(e.who, 'enemy'); assert.equal(e.kind, 'dodge'); assert.equal(e.hits.length, 0); }
    if (k === 'bell') assert.ok(['me', 'ally'].includes(e.who));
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
      if (['cherry', 'watermelon', 'chance'].includes(koyaku) && !s3.some(e => e.charge)) {
        assert.equal(me, meBefore3, 'レア役の第3停止でこちらは減らない');
        if (!r.fallback) tot[koyaku].push((sum(s3.map(e => e.dealt))) / r.next.enMax);
      }
      if (koyaku === 'bell' && s3[0].kind === 'hit' && !s3[0].special) tot.bell.push(s3[0].dealt / r.next.enMax);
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

// ---- 長いバトル（最大 20G）・仲間・必殺技ゲージ・敵の溜め・コンボ ----
test('長いバトル（1〜20G）: KO はちょうど最後・それまでどちらも 0 にならない・勝つ側は残る', () => {
  const rng = seeded(21);
  let fb = 0, turns = 0;
  for (let games = 1; games <= 20; games++) for (const win of [true, false]) for (let i = 0; i < 60; i++) {
    const bat = run(rng, { enemy: 1 + (i % 3), games, win, real: true });
    bat.forEach(({ r }, g) => {
      turns++; if (r.fallback) fb++;
      for (const e of stopsEx(r)) assert.ok(e.hp.me > 0 && e.hp.en > 0, 'stop で 0');
      if (g < games - 1) { assert.equal(r.ko, null); assert.equal(r.after.length, 0); }
      else {
        assert.equal(r.ko, win ? 'enemy' : 'me');
        if (win) { assert.equal(r.next.en, 0); assert.ok(r.next.me > 0); } else { assert.equal(r.next.me, 0); assert.ok(r.next.en > 0); }
      }
    });
  }
  assert.ok(fb / turns < 0.02, 'fallback ' + fb / turns);
});

test('長いバトルの波: 序盤は小さく削り合い、終盤ほど大きく減る。途中でリードが入れ替わることがある', () => {
  const rng = seeded(22);
  const early = [], late = [];
  let swaps = 0; const N = 600;
  for (let i = 0; i < N; i++) {
    const games = 16 + (i % 5), win = i % 2 === 0;
    const bat = run(rng, { enemy: 1 + (i % 3), games, win, real: true });
    const drop = ({ r, before }) => (before.me - r.next.me) / before.meMax + (before.en - r.next.en) / before.enMax;
    early.push(drop(bat[0]), drop(bat[1]));
    late.push(drop(bat[games - 3]), drop(bat[games - 2]));
    let lead = null, n = 0;
    for (const { r } of bat.slice(0, -1)) {
      const d = r.next.me / r.next.meMax - r.next.en / r.next.enMax;
      if (Math.abs(d) < 0.05) continue;
      const l = d > 0;
      if (lead !== null && l !== lead) n++;
      lead = l;
    }
    if (n > 0) swaps++;
  }
  const avg = xs => sum(xs) / xs.length;
  assert.ok(avg(late) > 1.6 * avg(early), JSON.stringify({ e: avg(early), l: avg(late) }));
  assert.ok(swaps / N > 0.3, 'lead change ' + swaps / N);
});

test('決着ゲームは HP だけでは分からない: 決着でない終盤のゲームの手前も、決着ゲームの手前と同じような HP の範囲にいることが多い', () => {
  const rng = seeded(23);
  let looks = 0;
  const N = 800;
  for (let i = 0; i < N; i++) {
    const games = 14, win = i % 2 === 0;
    const bat = run(rng, { enemy: 1 + (i % 3), games, win, real: true });
    const b = bat[games - 2].before;     // 決着の 1 つ前のゲームの手前
    const me = b.me / b.meMax, en = b.en / b.enMax;
    if (me >= 0.12 && en >= 0.12 && Math.min(me, en) <= 0.55) looks++;
    const f = bat[games - 1].before;     // 決着ゲームの手前も双方 12% 以上
    if (!bat[games - 2].r.fallback) assert.ok(f.me / f.meMax >= 0.12 && f.en / f.enMax >= 0.12, JSON.stringify(f));
  }
  assert.ok(looks / N > 0.4, 'looks ' + looks / N);
});

test('仲間: 開始時はまれ（勝つ約14%・負ける約8%）・チャンス目で必ず 1 人（最大 3 人）・途中参戦もまれに・最後まで残る', () => {
  const rng = seeded(24);
  const startN = { true: [0, 0], false: [0, 0] }, joinN = { true: [0, 0], false: [0, 0] };
  for (let i = 0; i < 12000; i++) {
    const win = i % 2 === 0;
    const r = B.turn(B.start(1 + (i % 3), rng), { win, gamesLeftIncludingThis: 5, koyaku: 'miss', heat: 2 }, rng);
    startN[win][1]++;
    if (r.joins.some(j => j.at === 'start')) startN[win][0]++;
    r.joins.forEach(j => { assert.ok(B.STYLES.includes(j.style)); });
    // 2 ゲーム目（チャンス目でない）の途中参戦
    const r2 = B.turn(r.next, { win, gamesLeftIncludingThis: 4, koyaku: 'bell', heat: 2 }, rng);
    joinN[win][1]++;
    if (r2.joins.length) { joinN[win][0]++; assert.ok(['stop1', 'stop2', 'stop3'].includes(r2.joins[0].at)); }
  }
  const sw = startN.true[0] / startN.true[1], sl = startN.false[0] / startN.false[1];
  assert.ok(sw > 0.11 && sw < 0.17, 'start win ' + sw);
  assert.ok(sl > 0.055 && sl < 0.105, 'start lose ' + sl);
  const jw = joinN.true[0] / joinN.true[1], jl = joinN.false[0] / joinN.false[1];
  assert.ok(jw > 0.018 && jw < 0.045, 'join win ' + jw);
  assert.ok(jl < 0.02 && jl < jw, 'join lose ' + jl);
  // チャンス目が続くと 3 人まで増え、それ以上は増えない（連携攻撃は毎回）
  for (let i = 0; i < 200; i++) {
    let bs = B.start(2, rng), prev = 0;
    for (let g = 0; g < 8; g++) {
      const r = B.turn(bs, { win: i % 2 === 0, gamesLeftIncludingThis: 8 - g, koyaku: 'chance', heat: 2 }, rng);
      assert.equal(r.allies.length, Math.min(3, prev + r.joins.length));
      if (prev < 3) assert.ok(r.joins.some(j => j.at === 'stop3'), 'チャンス目で駆けつけ');
      r.allies.forEach((a, k) => assert.equal(a.slot, k));
      const link = r.exchanges.stop3.filter(x => x.link);
      assert.equal(link.length, r.allies.length + 1);
      prev = r.allies.length;
      bs = r.next;
    }
    assert.equal(prev, 3);
  }
});

test('仲間はこちらの代わりに攻撃することがある（allyIndex 付き・タイプで形が違う）・反撃タイプは敵の攻撃を跳ね返す', () => {
  const rng = seeded(25);
  const kinds = {};
  let acts = 0, counters = 0;
  for (let i = 0; i < 1500; i++) {
    let bs = B.start(2, rng);
    for (let g = 0; g < 6; g++) {
      const k = g === 0 ? 'chance' : ['bell', 'miss', 'replay'][g % 3];
      const before = bs.allies.length;
      const r = B.turn(bs, { win: i % 2 === 0, gamesLeftIncludingThis: 6 - g, koyaku: k, heat: 2 }, rng);
      for (const e of stopsEx(r)) if (e.who === 'ally') {
        assert.equal(e.ally, true);
        assert.ok(e.allyIndex >= 0 && e.allyIndex < r.allies.length);
        if (!e.link) {
          acts++;
          const st = r.allies[e.allyIndex].style;
          kinds[st + ':' + e.kind] = true;
          if (e.kind === 'counter') { counters++; assert.equal(st, 'counter'); assert.equal(e.at, 'stop2'); }
        }
      }
      if (g > 0) assert.ok(r.allies.length >= before, '仲間は最後まで残る');
      bs = r.next;
    }
  }
  assert.ok(acts > 500 && counters > 50, JSON.stringify({ acts, counters }));
  assert.ok(kinds['magic:magic'] && kinds['combo:combo'] && kinds['counter:counter'], JSON.stringify(kinds));
});

test('必殺技ゲージ: こちら側の攻撃でたまり、100 に届いた攻撃が special（ゲージは 0 に戻る）。勝つバトルほど少し多い', () => {
  const rng = seeded(26);
  const sp = { true: 0, false: 0 };
  for (let i = 0; i < 1200; i++) {
    const win = i % 2 === 0;
    let bs = B.start(1 + (i % 3), rng);
    for (let g = 0; g < 10; g++) {
      const r = B.turn(bs, { win, gamesLeftIncludingThis: 10 - g, koyaku: pickReal(rng), heat: 2 }, rng);
      assert.ok(Number.isInteger(r.gauge) && r.gauge >= 0 && r.gauge <= 99, 'gauge ' + r.gauge);
      const ex = stopsEx(r);
      for (const e of ex) if (e.special) { assert.ok(e.who !== 'enemy'); assert.ok(e.dealt > 0); sp[win]++; }
      const last = ex.filter(e => e.who !== 'enemy' && e.dealt > 0).pop();
      if (last && last.special) assert.equal(r.gauge, 0);
      if (r.gauge < (bs.gauge | 0)) assert.ok(ex.some(e => e.special), 'ゲージが減るのは必殺技のときだけ');
      bs = r.next;
    }
  }
  assert.ok(sp.true > 600 && sp.false > 300, JSON.stringify(sp));
  assert.ok(sp.true > sp.false, JSON.stringify(sp));
});

test('敵の溜め: enemyCharge の次のゲームの第3停止で大技（charge）。リプレイなら回避・チェリーなら跳ね返す・負けるバトルほど溜めやすい', () => {
  const rng = seeded(27);
  const rate = { true: [0, 0], false: [0, 0] }, seen = {};
  const big = [], normal = [];
  for (let i = 0; i < 3000; i++) {
    const win = i % 2 === 0;
    let bs = B.start(2, rng), charged = false;
    for (let g = 0; g < 8; g++) {
      const k = pickReal(rng);
      const r = B.turn(bs, { win, gamesLeftIncludingThis: 8 - g, koyaku: k, heat: 2 }, rng);
      const s3 = r.exchanges.stop3, ch = s3.filter(e => e.charge);
      if (charged) {
        assert.equal(ch.length, 1, JSON.stringify(s3));
        const c = ch[0];
        seen[k + ':' + c.kind] = true;
        if (k === 'replay') { assert.equal(c.kind, 'dodge'); assert.equal(c.who, 'enemy'); }
        else if (k === 'cherry') { assert.ok(c.kind === 'counter' || r.fallback); assert.equal(c.who, 'me'); }
        else if (!r.fallback) { assert.equal(c.kind, 'charge'); assert.equal(c.who, 'enemy'); big.push(c.dealt); }
        assert.ok(!r.enemyCharge, '連続では溜めない');
      } else assert.equal(ch.length, 0);
      if (!charged && g >= 1) { rate[win][1]++; if (r.enemyCharge) rate[win][0]++; }
      if (g === 0) assert.equal(r.enemyCharge, false);
      for (const e of r.exchanges.stop2) if (e.who === 'enemy' && e.kind === 'hit') normal.push(e.dealt);
      charged = r.enemyCharge;
      bs = r.next;
    }
  }
  const w = rate.true[0] / rate.true[1], l = rate.false[0] / rate.false[1];
  assert.ok(w > 0.04 && w < 0.1 && l > 0.09 && l < 0.17 && l > w, JSON.stringify({ w, l }));
  const avg = xs => sum(xs) / xs.length;
  assert.ok(avg(big) > 1.8 * avg(normal), JSON.stringify({ big: avg(big), normal: avg(normal) }));
  for (const k of ['replay:dodge', 'cherry:counter', 'miss:charge', 'bell:charge']) assert.ok(seen[k], k);
});

test('コンボ数: こちら側のヒットで増え、敵の攻撃を受けると 0 に戻る。phase は消化ゲーム数だけで決まる', () => {
  const rng = seeded(28);
  for (let i = 0; i < 400; i++) {
    const games = 3 + (i % 18);
    let bs = B.start(2, rng), combo = 0;
    for (let g = 0; g < games; g++) {
      const r = B.turn(bs, { win: i % 2 === 0, gamesLeftIncludingThis: games - g, koyaku: pickReal(rng), heat: 2 }, rng);
      for (const e of stopsEx(r)) {
        if (e.who === 'enemy') { if (e.dealt > 0) combo = 0; assert.equal(e.combo, undefined); }
        else { if (e.dealt > 0) combo += e.hits.length; assert.equal(e.combo, combo); }
      }
      assert.equal(r.combo, combo);
      assert.equal(r.phase, g < 3 ? 'early' : g < 9 ? 'mid' : 'late');
      bs = r.next;
    }
  }
});

test('速さ: 20G のバトルを 1 回計画しきるのが平均 20ms 未満', () => {
  const rng = seeded(29);
  const N = 100, t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) run(rng, { enemy: 1 + (i % 3), games: 20, win: i % 2 === 0, real: true });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / N;
  assert.ok(ms < 20, 'avg ' + ms + 'ms');
});

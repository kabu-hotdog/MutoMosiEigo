// 演出シナリオ: バトル専用の演出（js/slot-scenario-battle.js・仕様 §14 とその違和感の追記）
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-scenario');
const BX = require('../js/slot-scenario-battle');
const Battle = require('../js/slot-battle');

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
const T = ['stop1', 'stop2', 'stop3'];
const hpSteps = sc => T.flatMap(t => sc[t].filter(s => s.type === 'hp').map(s => Object.assign({ at: t }, s)));

// エンジンと同じ形の cue.battleTurn で 1 バトル分 build する。heatOf(win) で毎ゲームの熱さ
function runBattle(rng, { win, games, enemy = 2, heatOf, koyakuOf, promo = false }) {
  let bs = Battle.start(enemy, rng);
  const out = [];
  for (let b = 1; b <= games; b++) {
    const koyaku = koyakuOf ? koyakuOf(b) : KOYAKU[Math.floor(rng() * KOYAKU.length)];
    const heat = heatOf(win, rng);
    const bt = Battle.turn(bs, { win, gamesLeftIncludingThis: games - b + 1, koyaku, heat }, rng);
    bs = bt.next;
    const cue = { heat, battle: b, enemy, battleTurn: { exchanges: bt.exchanges, after: bt.after, hp: { me: bs.me, meMax: bs.meMax, en: bs.en, enMax: bs.enMax },
                  allies: bt.allies, joins: bt.joins, gauge: bt.gauge, enemyCharge: bt.enemyCharge, combo: bt.combo, phase: bt.phase } };
    let ctx;
    if (promo) {
      cue.promoBattle = true;
      if (b === games) cue.battleFinal = true;
      ctx = { mode: 'at', heat, koyaku, cue, events: [] };
    } else {
      if (b === games) { cue.battleFinal = true; cue.reveal = win ? 'at' : 'fake'; cue.push = heat; }
      const events = b === games && win ? [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] : [];
      ctx = { mode: 'normal', stage: 'zencho', heat, koyaku, cue, events };
    }
    const sc = S.build(ctx, rng);
    out.push({ sc, bt, cue, lv: sc.lever.find(s => s.type === 'battle') });
  }
  return out;
}
// 前兆の熱さの表（slot-spec の HEAT.normal と同じ重み）
const HIT = [30, 20, 18, 17, 10, 5], MISS = [72, 16, 7, 4, 1, 0];
function pick(w, rng) { let t = w.reduce((a, b) => a + b, 0), r = rng() * t; for (let i = 0; i < w.length; i++) { if (r < w[i]) return i; r -= w[i]; } return 0; }
const realHeat = (win, rng) => pick(win ? HIT : MISS, rng);

test('バトル: レバーの battle ステップが最初・仲間/ゲージ/戦場の印がつく。駆けつけは at の停止の最初の攻防の前', () => {
  const rng = seeded(501);
  let joinsSeen = 0, startJoins = 0;
  for (let i = 0; i < 400; i++) {
    const g = runBattle(rng, { win: i % 2 === 0, games: 3 + (i % 18), heatOf: realHeat, koyakuOf: b => (b % 4 === 2 ? 'chance' : KOYAKU[(b + i) % 6]) });
    for (const { sc, bt, lv } of g) {
      assert.equal(sc.lever[0].type, 'battle');
      assert.ok(['early', 'mid', 'late'].includes(lv.field));
      assert.equal(lv.field, bt.phase);
      assert.ok(lv.wave >= 0 && lv.wave <= 3);
      assert.equal(lv.gauge, bt.gauge);
      // パーティ = このゲームの後の仲間から、停止で駆けつける仲間を除いたもの
      const stopJoin = bt.joins.filter(j => j.at !== 'start').map(j => j.slot);
      assert.deepEqual(lv.party.map(a => a.slot), bt.allies.map(a => a.slot).filter(s => !stopJoin.includes(s)));
      assert.deepEqual(lv.joinsStart, bt.joins.filter(j => j.at === 'start').map(j => j.slot));
      startJoins += lv.joinsStart.length;
      const h = hpSteps(sc);
      for (const j of bt.joins.filter(j => j.at !== 'start')) {
        joinsSeen++;
        const first = h.find(s => s.at === j.at);
        assert.ok(first && first.join && first.join.some(x => x.slot === j.slot && x.style === j.style && typeof x.line === 'string'), JSON.stringify(j));
      }
      h.filter(s => s.join).forEach(s => assert.equal(h.find(x => x.at === s.at), s));   // 停止の最初の攻防だけ
      // 仲間の攻撃は仲間（slot・タイプ）付き。必殺技の添字
      const ex = T.flatMap(t => bt.exchanges[t]);
      h.forEach((s, k) => {
        if (ex[k].who === 'ally') { assert.equal(s.ally.slot, ex[k].allyIndex); assert.ok(['combo', 'magic', 'counter'].includes(s.ally.style)); }
        assert.equal(!!s.special, !!ex[k].special);
        assert.equal(!!s.charge, !!ex[k].charge);
      });
      const gi = h.filter(s => s.gi != null).map(s => s.gi);
      assert.deepEqual(gi, gi.map((_, k) => k));
      assert.equal(lv.gN, gi.length);
      const sp = h.filter(s => s.special && s.gi != null);
      assert.equal(lv.gSp, sp.length ? sp[sp.length - 1].gi : -1);
      // 溜めの警告: enemyCharge のゲームの最後の攻防だけ（決着のゲームでは出さない）
      const warn = h.filter(s => s.chargeWarn);
      assert.equal(warn.length, bt.enemyCharge && !g.find(x => x.bt === bt).cue.battleFinal ? 1 : 0);
      if (warn.length) assert.equal(warn[0], h[h.length - 1]);
      assert.equal(lv.charged, ex.some(e => e.charge));
    }
  }
  assert.ok(joinsSeen > 100, 'joins ' + joinsSeen);
  assert.ok(startJoins > 5, 'start joins ' + startJoins);
});

test('バトルの違和感: HP の数字はサーバーの値のまま。効かない攻撃は dealt 0 の guard/phantom だけ。1 ゲームに 1 つまで', () => {
  const rng = seeded(502);
  for (let i = 0; i < 600; i++) {
    const g = runBattle(rng, { win: rng() < 0.5, games: 3 + (i % 18), heatOf: () => 3 + Math.floor(rng() * 3) });
    for (const { sc, bt, lv } of g) {
      const h = hpSteps(sc), ex = T.flatMap(t => bt.exchanges[t]);
      h.forEach((s, k) => {
        assert.equal(s.to.me, ex[k].hp.me); assert.equal(s.to.enemy, ex[k].hp.en);
        assert.deepEqual(s.hits, ex[k].hits);
        if (s.noEffect) { assert.equal(ex[k].who, 'enemy'); assert.ok(['guard', 'phantom'].includes(ex[k].kind)); assert.equal(ex[k].dealt, 0); assert.deepEqual(s.to, s.from); }
        if (s.down) { assert.equal(ex[k].who, 'enemy'); assert.equal(s.at, 'stop2'); assert.ok(ex[k].dealt > 0); }
        if (s.fear) assert.equal(ex[k].who, 'enemy');
      });
      const n = h.filter(s => s.noEffect || s.down || s.fear || s.surge || s.qqq || s.rainbowHp).length + (lv.bgmCut ? 1 : 0);
      assert.ok(n <= 1, 'odd ' + n);
      if (lv.bgmCut) assert.ok(lv.bgmCut >= 2500 && lv.bgmCut <= 4000);
    }
  }
});

test('バトルの確定（虹の HP バー・???）は熱さ 5 だけ = 勝つバトルだけ。昇格バトルには出さない。激アツの違和感は熱いほど多く、外れでもまれ', () => {
  const rng = seeded(503);
  const tally = { win: { games: 0, odd: 0, confirm: 0 }, lose: { games: 0, odd: 0, confirm: 0 } };
  const byHeat = [0, 0, 0, 0, 0, 0].map(() => ({ n: 0, odd: 0 }));
  for (let i = 0; i < 3000; i++) {
    const win = i % 2 === 0, side = win ? 'win' : 'lose';
    for (const { sc, cue, lv } of runBattle(rng, { win, games: 3 + (i % 18), heatOf: realHeat })) {
      const h = hpSteps(sc);
      const confirm = h.some(s => s.qqq || s.rainbowHp);
      const odd = h.some(s => s.noEffect || s.down || s.fear || s.surge) || !!lv.bgmCut;
      tally[side].games++; if (odd) tally[side].odd++; if (confirm) tally[side].confirm++;
      byHeat[cue.heat].n++; if (odd) byHeat[cue.heat].odd++;
      if (confirm) { assert.equal(cue.heat, 5); assert.ok(win); h.filter(s => s.qqq || s.rainbowHp).forEach(s => assert.equal(s.color, 5)); }
    }
  }
  assert.equal(tally.lose.confirm, 0);
  assert.ok(tally.win.confirm > 0);
  // 勝つバトルの方がずっと多い（外れでもまれ）
  const pw = tally.win.odd / tally.win.games, pl = tally.lose.odd / tally.lose.games;
  assert.ok(pl > 0 && pl < 0.03, 'lose ' + pl);
  assert.ok(pw > 3 * pl, 'win ' + pw + ' lose ' + pl);
  assert.ok(byHeat[4].odd / byHeat[4].n > 0.2 && byHeat[0].odd / byHeat[0].n < 0.02, JSON.stringify(byHeat));
  // 昇格バトル: 熱さ 5 でも確定は出さない（攻防の色は金まで）
  for (let i = 0; i < 300; i++) {
    for (const { sc } of runBattle(rng, { win: true, games: 5 + (i % 10), heatOf: () => 5, promo: true })) {
      const h = hpSteps(sc);
      assert.ok(!h.some(s => s.qqq || s.rainbowHp));
      h.forEach(s => assert.ok(s.color <= 4));
    }
  }
});

test('バトル: 声援は仲間がいるゲームだけ（仲間の slot・短い掛け声）。説明の文字は出さない', () => {
  const rng = seeded(504);
  let cheers = 0;
  for (let i = 0; i < 400; i++) {
    for (const { sc, bt } of runBattle(rng, { win: true, games: 6, heatOf: realHeat, koyakuOf: b => (b === 2 ? 'chance' : 'bell') })) {
      const h = hpSteps(sc).filter(s => s.cheer);
      assert.ok(h.length <= 1);
      if (h.length) {
        cheers++;
        assert.ok(bt.allies.some(a => a.slot === h[0].cheer.slot));
        assert.ok(BX.CHEER_LINES.includes(h[0].cheer.text));
        assert.ok(h[0].who === 'me' || h[0].who === 'ally');
      }
    }
  }
  assert.ok(cheers > 200, 'cheers ' + cheers);
});

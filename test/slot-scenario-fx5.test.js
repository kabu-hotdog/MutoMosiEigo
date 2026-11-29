// 演出シナリオ: 仕様 11・12・13 の追加演出（js/slot-scenario-fx5.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-scenario');
const FX = require('../js/slot-scenario-fx5');
const Engine = require('../js/slot-engine');
const SPEC = require('../js/slot-spec');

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
const ALL = ['lever', 'stop1', 'stop2', 'stop3', 'after', 'next'];
const steps = sc => ALL.flatMap(t => sc[t].map(s => Object.assign({ at: t }, s)));
const KOYAKU = ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss'];
const REVEAL = ['rainbow', 'blackout', 'kyuin', 'revive', 'freeze'];
const isConfirm = s => FX.CONFIRM.includes(s.type) || (s.type === 'passBoard' && s.found) || (s.type === 'stamp' && s.hanamaru) || (s.type === 'expectMeter' && s.pct === 100);

function anyCase(rng) {
  const mode = ['normal', 'zencho', 'cz', 'hikimodoshi'][Math.floor(rng() * 4)];
  const heat = Math.floor(rng() * 6), win = rng() < 0.35, koyaku = KOYAKU[Math.floor(rng() * 6)];
  const stage = mode === 'zencho' ? 'zencho' : ['day', 'evening', 'night'][Math.floor(rng() * 3)];
  let cue = { heat, stage }, events = [];
  if (win) {
    if (mode === 'cz') { cue.reveal = 'cz_win'; events = [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }]; }
    else if (mode === 'hikimodoshi') { cue.reveal = 'hiki_win'; events = [{ type: 'hiki_win' }]; }
    else { cue.reveal = 'at'; events = [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }]; }
  }
  const navi = koyaku === 'bell' && rng() < 0.5 ? [0, 1, 2] : null;
  return { mode, stage, heat, koyaku, cue, events, navi, cz: mode === 'cz' ? { left: 3 } : null, hiki: mode === 'hikimodoshi' ? { left: 3 } : null };
}

test('第5弾: 色は熱さ以下・確定（台が逆さま・全部7・合格・花丸・100%）は当たりのときだけ・告知の手前・1 ゲームに 1 つずつまで', () => {
  const rng = seeded(51);
  const seen = {};
  for (let i = 0; i < 60000; i++) {
    const ctx = anyCase(rng);
    const sc = S.build(ctx, rng);
    const win = S.winOf(ctx.cue, ctx.events);
    const all = steps(sc), fx = all.filter(s => FX.TYPES.includes(s.type));
    // 何も出ないゲームには足さない（演出の頻度を変えない）
    if (fx.length) assert.ok(all.some(s => !FX.TYPES.includes(s.type)), 'fx5 だけのゲーム');
    for (const s of fx) {
      seen[s.type] = (seen[s.type] || 0) + 1;
      if (isConfirm(s)) {
        assert.ok(win, s.type + ' が外れで出た');
        assert.equal(s.announce, true); assert.equal(s.color, 5);
        const list = sc[s.at], k = list.findIndex(x => x.type === s.type && x.announce);
        assert.ok(REVEAL.includes(list[k + 1].type), '告知の手前ではない ' + list[k + 1].type);
        assert.equal(list[k].block, true);
      } else {
        assert.ok((s.color | 0) <= ctx.heat, s.type + ' color ' + s.color + ' heat ' + ctx.heat);
        assert.ok(!s.announce);
        assert.ok(['lever', 'after'].includes(s.at), s.type + '@' + s.at);
      }
      // 見せ終わるまで停止できない（hold → block）: 金以上の大事なものだけ
      if (s.at === 'lever') {
        const important = s.type === 'examStage' || (s.type === 'expectMeter' && s.pct >= 80) || (s.type === 'omenCard' && s.card === 'sun') || (s.type === 'lightning' && s.n >= 2);
        assert.equal(s.block, important, s.type + ' block ' + s.block);
        if (important) assert.ok(s.color >= 4);
      }
      if (s.type === 'stopMerge') { assert.notEqual(ctx.koyaku, 'bell'); assert.equal(ctx.navi, null); assert.ok(ctx.heat >= 4); }
      if (FX.SMALL.includes(s.type)) { assert.equal(ctx.mode === 'zencho' ? 'normal' : ctx.mode, 'normal'); assert.ok(s.color <= 2); }
    }
    const c = t => fx.filter(s => t.includes(s.type) && !isConfirm(s)).length;
    assert.ok(c(FX.AIR) <= 1); assert.ok(c(FX.HOT) <= 1); assert.ok(c(FX.SMALL) <= 1);
    assert.ok(all.filter(s => isConfirm(s) || ['timeStop', 'leverFly'].includes(s.type) || (s.type === 'testReturn' && s.score === 100)).length <= 1, '確定演出が 2 つ');
  }
  for (const t of FX.TYPES) assert.ok(seen[t] > 0, t + ' が一度も出ない');
});

test('第5弾: AT 中・継続チャレンジ・決定フェーズ・バトル中には出さない', () => {
  const rng = seeded(52);
  for (let i = 0; i < 6000; i++) {
    const heat = Math.floor(rng() * 6), koyaku = KOYAKU[Math.floor(rng() * 6)];
    for (const mode of ['decide', 'at', 'challenge']) {
      const sc = S.build({ mode, heat, koyaku, cue: { heat }, events: mode === 'at' && rng() < 0.3 ? [{ type: 'uwanose', games: 30, phase: 'at' }] : [],
        challenge: mode === 'challenge' ? { left: 5, got: 2 } : null }, rng);
      assert.deepEqual(steps(sc).filter(s => FX.TYPES.includes(s.type)).map(s => s.type), []);
    }
    const b = S.build({ mode: 'normal', stage: 'zencho', heat, koyaku, cue: { heat, battle: 1 + (i % 4), enemy: 2 }, events: [] }, rng);
    assert.deepEqual(steps(b).filter(s => FX.TYPES.includes(s.type)).map(s => s.type), []);
  }
});

test('第5弾: エンジンで回すと 通常時の演出の割合は変わらず、小さな演出は通常時の 1〜3 割・熱い演出は熱さに正直。結果の乱数は使わない', () => {
  for (const [m, seed] of [['A', 61], ['B', 62]]) {
    const model = SPEC.MODELS[m];
    // 結果の乱数（rng・fx）は演出（srng）を作っても作らなくても同じ結果になる
    const run = (build) => {
      const rng = seeded(seed), fx = seeded(seed + 1), srng = seeded(seed + 2);
      let st = Engine.initialState(), log = [], n = 0, small = 0, hotByHeat = [0, 0, 0, 0, 0, 0], nByHeat = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 20000; i++) {
        const before = Engine.publicState(st), hidden = st.mode;
        const r = Engine.spin(model, 6, st, rng, null, fx);
        log.push(r.koyaku + (r.cue.heat | 0));
        if (build) {
          const sc = S.build(S.context(r, before), srng);
          if (hidden === 'normal') {
            n++;
            const f = steps(sc);
            if (f.some(s => FX.SMALL.includes(s.type))) small++;
            nByHeat[r.cue.heat | 0]++;
            if (f.some(s => FX.HOT.includes(s.type) && !s.announce)) hotByHeat[r.cue.heat | 0]++;
          }
        }
        st = r.pendingStop ? Engine.settleStop(model, 6, r.state, r.navi || null, rng).state : r.state;
      }
      return { log: log.join(','), small: small / Math.max(1, n), hot: hotByHeat.map((h, k) => h / Math.max(1, nByHeat[k])) };
    };
    const a = run(true), b = run(false);
    assert.equal(a.log, b.log, '演出を作ると結果が変わった');
    assert.ok(a.small >= 0.1 && a.small <= 0.3, m + ' small ' + a.small);

    assert.ok(a.hot[0] === 0, m + ' heat0 hot ' + a.hot[0]);
    assert.ok(a.hot[4] > a.hot[1], m + ' hot ' + a.hot.join(','));
  }
});

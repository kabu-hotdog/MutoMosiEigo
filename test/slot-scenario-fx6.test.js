// 演出シナリオ: 仕様 §15 の追加演出・第6弾（js/slot-scenario-fx6.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-scenario');
const FX = require('../js/slot-scenario-fx6');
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
const FX6 = s => FX.TYPES.includes(s.type) || (FX.CONF_KINDS.includes(s.type) && s.announce);
// どの弾の確定演出か（虹・announce）
const isConfirm = s => (s.announce && s.color === 5 && ['testReturn', 'passBoard', 'stamp', 'expectMeter', 'mockGrade', 'redPen', 'numberFx', 'notifFlood', 'shadowBreak'].includes(s.type)) ||
  ['timeStop', 'leverFly', 'cabinetFlip', 'allSeven', 'perfectPapers', 'ovation', 'fake777', 'avatarLine'].includes(s.type);
const HOLD = s => (s.type === 'pomodoro' && s.color >= 4) || (s.type === 'mathBoard' && s.answer === 777) || (s.type === 'examPaper' && s.color >= 4) ||
  s.type === 'sokomade' || (s.type === 'shootingStars' && s.n >= 2) || s.type === 'omamori' || (s.type === 'zawa' && s.color >= 4) ||
  (s.type === 'numberFx' && s.kind === 'seven') || s.type === 'notifFlood' || s.type === 'shadowBreak';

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

test('第6弾: 色は熱さ以下・確定は当たりのときだけ・告知の手前・1 ゲームに確定 1 つまで・金以上の大事なものは停止不可', () => {
  const rng = seeded(151);
  const seen = {};
  for (let i = 0; i < 80000; i++) {
    const ctx = anyCase(rng);
    const sc = S.build(ctx, rng);
    const win = S.winOf(ctx.cue, ctx.events);
    const all = steps(sc), fx = all.filter(FX6);
    if (fx.length) assert.ok(all.some(s => !FX6(s)), 'fx6 だけのゲーム');
    for (const s of fx) {
      seen[s.type + (s.announce ? '!' : '')] = 1;
      if (s.announce) {
        assert.ok(win, s.type + ' の確定が外れで出た'); assert.equal(s.color, 5);
        const list = sc[s.at], k = list.findIndex(x => x === sc[s.at].find(y => y.type === s.type && y.announce));
        assert.ok(REVEAL.includes(list[k + 1].type), '告知の手前ではない ' + list[k + 1].type);
        assert.equal(list[k].block, true);
      } else {
        assert.ok((s.color | 0) <= ctx.heat, s.type + ' color ' + s.color + ' heat ' + ctx.heat);
        if (s.at !== 'lever' && s.at !== 'after') { assert.equal(s.at, 'stop3'); assert.ok(ctx.heat >= 4); }
        if (s.at !== 'after') assert.equal(s.block, HOLD(s), s.type + ' block ' + s.block);
        if (HOLD(s)) assert.ok(s.color >= 3);
      }
      if (s.type === 'spinButtons') { assert.notEqual(ctx.koyaku, 'bell'); assert.equal(ctx.navi, null); assert.ok(!all.some(x => x.type === 'stopMerge')); }
      if (['nightSnack', 'shootingStars'].includes(s.type)) assert.equal(ctx.stage, 'night');
      if (s.type === 'fake777') assert.ok(ctx.mode === 'normal' || ctx.mode === 'zencho');
      if (s.type === 'mockGrade' && s.grade === 'S') assert.ok(s.announce);
      if (s.type === 'notifFlood' && s.n >= 999) assert.ok(s.announce);
      if (s.type === 'numberFx') assert.ok(['medals', 'net', 'games', 'points'].includes(s.target));
    }
    assert.ok(all.filter(isConfirm).length <= 1, '確定演出が 2 つ: ' + all.filter(isConfirm).map(s => s.type).join(','));
    assert.ok(fx.filter(s => FX.AIR.includes(s.type)).length <= 1);
    assert.ok(fx.filter(s => FX.HOT.includes(s.type) && !s.announce).length <= 1);
  }
  for (const t of FX.TYPES) assert.ok(seen[t] || seen[t + '!'], t + ' が一度も出ない');
  for (const t of FX.CONF_KINDS) assert.ok(seen[t + '!'], t + ' の確定が一度も出ない');
});

test('第6弾: AT 中・継続チャレンジ・決定フェーズ・バトル中には出さない', () => {
  const rng = seeded(152);
  for (let i = 0; i < 6000; i++) {
    const heat = Math.floor(rng() * 6), koyaku = KOYAKU[Math.floor(rng() * 6)];
    for (const mode of ['decide', 'at', 'challenge']) {
      const sc = S.build({ mode, heat, koyaku, cue: { heat }, events: [], challenge: mode === 'challenge' ? { left: 5, got: 2 } : null }, rng);
      assert.deepEqual(steps(sc).filter(s => FX.TYPES.includes(s.type)).map(s => s.type), []);
    }
    const b = S.build({ mode: 'normal', stage: 'zencho', heat, koyaku, cue: { heat, battle: 1 + (i % 4), enemy: 2 }, events: [] }, rng);
    assert.deepEqual(steps(b).filter(s => FX.TYPES.includes(s.type)).map(s => s.type), []);
  }
});

test('第6弾: エンジンで回すと 結果の乱数は使わない（演出を作っても作らなくても同じ結果）・熱い演出は熱さに正直・通常時の演出の割合は変わらない', () => {
  for (const [m, seed] of [['A', 161], ['B', 162]]) {
    const model = SPEC.MODELS[m];
    const run = (build) => {
      const rng = seeded(seed), fx = seeded(seed + 1), srng = seeded(seed + 2);
      let st = Engine.initialState(), log = [], n = 0, any = 0, hot = [0, 0, 0, 0, 0, 0], nh = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 20000; i++) {
        const before = Engine.publicState(st), hidden = st.mode;
        const r = Engine.spin(model, 6, st, rng, null, fx);
        log.push(r.koyaku + (r.cue.heat | 0) + (r.cue.reveal || ''));
        if (build) {
          const sc = S.build(S.context(r, before), srng);
          if (hidden === 'normal') {
            n++; if (S.hasAny(sc)) any++;
            const h = r.cue.heat | 0; nh[h]++;
            if (steps(sc).some(s => FX.HOT.includes(s.type) && !s.announce)) hot[h]++;
          }
        }
        st = r.pendingStop ? Engine.settleStop(model, 6, r.state, r.navi || null, rng).state : r.state;
      }
      return { log: log.join(','), any: any / Math.max(1, n), hot: hot.map((x, k) => x / Math.max(1, nh[k])) };
    };
    const a = run(true), b = run(false);
    assert.equal(a.log, b.log, '演出を作ると結果が変わった');
    assert.ok(a.any >= 0.30 && a.any <= 0.40, m + ' normal ' + a.any);
    assert.equal(a.hot[0], 0);
    assert.ok(a.hot[4] > a.hot[1], m + ' hot ' + a.hot.join(','));
  }
});

test('止まった瞬間にリールが化ける確定（全部7・偽の 7 揃い・アバター揃い）は同じゲームの after だけ（後告知の next には出さない）', () => {
  const rng = seeded(707);
  const seen = {};
  for (let i = 0; i < 80000; i++) {
    const ctx = anyCase(rng);
    const sc = S.build(ctx, rng);
    for (const s of steps(sc)) {
      if (!['allSeven', 'fake777', 'avatarLine'].includes(s.type)) continue;
      assert.equal(s.at, 'after', s.type + ' が ' + s.at);
      seen[s.type] = 1;
    }
  }
  assert.deepEqual(Object.keys(seen).sort(), ['allSeven', 'avatarLine', 'fake777']);
});

// 演出シナリオ: 仕様 8・9 の追加演出（js/slot-scenario-fx4.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-scenario');
const FX = require('../js/slot-scenario-fx4');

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
const AMBIENT = ['avatarAct', 'bgProp', 'coinSound', 'avatarJump', 'reelShadow', 'weather', 'pencil', 'chalk'];
const HOT = ['herd', 'lcdCrack', 'gimmickDrop', 'reelRespin', 'treasure', 'spectators', 'phoneNotif', 'testReturn', 'specialBgm'];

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
  return { mode, stage, heat, koyaku, cue, events, cz: mode === 'cz' ? { left: 3 } : null, hiki: mode === 'hikimodoshi' ? { left: 3 } : null };
}

test('追加演出: 色は熱さ以下・確定（時間停止・レバーが吹っ飛ぶ・100 点）は当たりのときだけ・告知の手前', () => {
  const rng = seeded(31);
  const seen = {};
  for (let i = 0; i < 40000; i++) {
    const ctx = anyCase(rng);
    const sc = S.build(ctx, rng);
    const win = S.winOf(ctx.cue, ctx.events);
    const fx = steps(sc).filter(s => FX.TYPES.includes(s.type));
    for (const s of fx) {
      seen[s.type] = (seen[s.type] || 0) + 1;
      if (!s.announce) assert.ok((s.color | 0) <= ctx.heat, s.type + ' color ' + s.color + ' heat ' + ctx.heat);
      if (FX.CONFIRM.includes(s.type) || (s.type === 'testReturn' && s.score === 100)) {
        assert.ok(win, s.type + ' が外れで出た');
        const list = sc[s.at], k = list.findIndex(x => x === sc[s.at].find(y => y.type === s.type));
        assert.ok(['rainbow', 'blackout', 'kyuin', 'revive', 'freeze'].includes(list[k + 1].type), '告知の手前ではない ' + list[k + 1].type);
        assert.equal(list[k].block, true);
      }
      if (['stop1', 'stop2', 'stop3'].includes(s.at)) assert.ok(ctx.heat >= 3, s.type + '@' + s.at + ' heat ' + ctx.heat);
      // スマホ通知・宝箱・カウントダウンは見せ終わるまで停止できない（block）。ほかは停止と並行
      if (['lever', 'stop1', 'stop2', 'stop3'].includes(s.at)) assert.equal(s.block, ['phoneNotif', 'treasure', 'countdown'].includes(s.type) || s.hold === true, s.type);
      // hold（見せ終わるまで停止不可）は 役物落下・金の割れ・金の群れ（12 頭以上）・5 人の観戦者 だけ
      if (s.hold) assert.ok(s.type === 'gimmickDrop' || (s.type === 'lcdCrack' && s.phase === 3) || (s.type === 'herd' && s.n >= 12) || (s.type === 'spectators' && s.n === 5), JSON.stringify(s));
      if (s.type === 'gimmickDrop' || (s.type === 'lcdCrack' && s.phase === 3) || (s.type === 'herd' && s.n >= 12) || (s.type === 'spectators' && s.n === 5)) assert.equal(s.block, true, s.type);
      if ((s.type === 'lcdCrack' && s.phase < 3) || (s.type === 'herd' && s.n < 12)) assert.equal(s.block, false, s.type);
      if (s.type === 'treasure' && s.empty) assert.ok(!win);
      if (s.type === 'specialBgm') { assert.ok(['normal', 'zencho'].includes(ctx.mode)); assert.ok(ctx.heat >= 4); }
      if (['herd', 'lcdCrack', 'gimmickDrop', 'spectators', 'phoneNotif'].includes(s.type)) assert.ok(ctx.heat >= 3);
      if (s.type === 'reelRespin') assert.ok(ctx.heat >= 4);
      if (s.type === 'gimmickDrop' && s.full) assert.ok(ctx.heat >= 4);
    }
    // 1 ゲームに空気の演出 1 つ・熱い演出 1 つまで（ひび割れ・宝箱は停止ごとに続く 1 つ）
    assert.ok(new Set(fx.filter(s => AMBIENT.includes(s.type) && !s.red).map(s => s.type)).size <= 1);
    assert.ok(new Set(fx.filter(s => HOT.includes(s.type) && !(s.type === 'testReturn' && s.score === 100)).map(s => s.type)).size <= 1);
  }
  for (const t of FX.TYPES.filter(t => t !== 'countdown')) assert.ok(seen[t] > 0, t + ' が一度も出ない');
});

test('追加演出: AT 中・継続チャレンジ・決定フェーズ・バトル中には出さない', () => {
  const rng = seeded(32);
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

test('先読みカウントダウン: cue.countdown があればレバーで数字（毎回音つき・0 は別の音）', () => {
  const rng = seeded(33);
  for (const n of [3, 2, 1, 0]) {
    const sc = S.build({ mode: 'normal', heat: 1, koyaku: 'miss', cue: { heat: 1, countdown: n }, events: [] }, rng);
    const c = sc.lever.filter(s => s.type === 'countdown');
    assert.equal(c.length, 1); assert.equal(c[0].n, n); assert.equal(c[0].block, true);   // 大きい数字の間は停止できない
    assert.equal(c[0].sound, n === 0 ? 'countdown_zero' : 'countdown');
  }
  assert.equal(S.build({ mode: 'normal', heat: 1, koyaku: 'miss', cue: { heat: 1 }, events: [] }, rng).lever.filter(s => s.type === 'countdown').length, 0);
});

test('先読みカウントダウン: ほかのレバーの演出（カットイン・フリーズ・バトルの画面など）より先（レバーの最初）', () => {
  const rng = seeded(34);
  let withOthers = 0, battles = 0;
  for (let i = 0; i < 20000; i++) {
    const ctx = anyCase(rng);
    ctx.cue.countdown = Math.floor(rng() * 6);
    if (i % 5 === 0 && ctx.mode !== 'cz' && ctx.mode !== 'hikimodoshi') { ctx.cue.battle = 1 + (i % 7); ctx.cue.enemy = 2; battles++; }
    const sc = S.build(ctx, rng);
    const k = sc.lever.findIndex(s => s.type === 'countdown');
    assert.equal(k, 0, 'countdown at ' + k + ': ' + sc.lever.map(s => s.type).join(','));
    assert.equal(sc.lever.filter(s => s.type === 'countdown').length, 1);
    assert.equal(sc.lever[0].block, true);
    if (sc.lever.length > 1) withOthers++;
    if (ctx.cue.battle) assert.ok(sc.lever.some(s => s.type === 'battle'));
  }
  assert.ok(withOthers > 1000 && battles > 1000);
});

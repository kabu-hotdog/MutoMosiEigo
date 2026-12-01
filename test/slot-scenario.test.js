const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-scenario');
const Engine = require('../js/slot-engine');
const SPEC = require('../js/slot-spec');

// 種付き乱数（結果を再現できるように）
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
const MODES = ['normal', 'zencho', 'cz', 'decide', 'at', 'challenge'];
const KOYAKU = ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss'];

// 形と中身の検査（どの ctx でも守ること）
function check(sc, ctx) {
  for (const t of ALL) assert.ok(Array.isArray(sc[t]), t);
  assert.ok(['stop3', 'nextLever', 'battle', null].includes(sc.announce), String(sc.announce));
  const win = typeof ctx.win === 'boolean' ? ctx.win : S.winOf(ctx.cue, ctx.events);
  const heat = ctx.heat != null ? ctx.heat : (ctx.cue || {}).heat || 0;
  for (const s of steps(sc)) {
    assert.ok(S.TYPES.includes(s.type), 'unknown type ' + s.type);
    if (S.CONFIRM.includes(s.type)) assert.ok(win, '確定演出が外れで出た: ' + s.type + ' ' + JSON.stringify(ctx.cue));
    if (s.color != null) {
      assert.ok(Number.isInteger(s.color) && s.color >= 0 && s.color <= 5, 'color ' + s.color);
      // 3 回目のカットインは金（赤の熱さでもガセの金がありうる）
      if (!s.announce && !(s.type === 'cutin' && s.n === 3)) assert.ok(s.color <= heat, `${s.type}@${s.at} color ${s.color} > heat ${heat}`);
    }
    if (s.type === 'cutin') {
      assert.ok(s.n >= 1 && s.n <= 3);
      if (s.n === 3) { assert.ok(s.color === 4 || (s.color === 5 && heat === 5)); assert.equal(s.at, 'stop3'); } else assert.equal(s.at, 'lever');
      if (s.rival) assert.equal(s.n, 3);
      assert.ok(heat >= 2, 'cutin at heat ' + heat);
    }
    if (s.type === 'stepup') assert.ok(s.level >= 1 && s.level <= 5);
    if (s.type === 'push' || s.type === 'czPush') assert.ok(['press', 'long', 'mash'].includes(s.kind));
  }
  // 停止を妨げない: lever / stop1〜3 で待たせるのは reelDelay・reelHold・freeze だけ
  for (const t of ['lever', 'stop1', 'stop2', 'stop3']) for (const s of sc[t]) {
    assert.equal(typeof s.block, 'boolean', s.type);
    assert.equal(s.block, ['reelDelay', 'reelHold', 'freeze', 'cutin', 'sevenRoulette', 'stageChange', 'phoneNotif', 'treasure', 'countdown', 'sevenRain'].includes(s.type) || s.hold === true, t + ' ' + s.type + ' block=' + s.block);
  }
  for (const t of ['after', 'next']) for (const s of sc[t]) assert.equal(typeof s.block, 'boolean', s.type);
  for (const s of sc.after) if (s.type === 'push' || s.type === 'czPush') assert.equal(s.block, true);
  // PUSH はアツいときだけ: 決着の PUSH は色（= 熱さ）が赤以上、発展の PUSH は金以上。色は熱さを超えない
  const pushes = steps(sc).filter(s => s.type === 'push' || s.type === 'czPush');
  for (const p of pushes) {
    assert.equal(p.at, 'after');
    assert.ok(p.color <= heat);
    assert.ok(p.decisive ? p.color >= 3 : p.color >= 4, 'push color ' + p.color + ' decisive=' + p.decisive);
    if (p.decisive) assert.equal(p.color, Math.min((ctx.cue || {}).push, heat));
  }
  const pushColor = (ctx.cue || {}).push != null ? Math.min(ctx.cue.push, heat) : -1;
  if (pushColor >= 3) assert.ok(pushes.some(p => p.decisive), '決着の PUSH がない（色 ' + pushColor + '）');
  else assert.ok(!pushes.some(p => p.decisive), '緑以下で決着の PUSH');
  // 停止ごとの発展・リールを待たせる演出は赤以上だけ（reelHold は金以上）
  // （決定フェーズの玉・上乗せは場面の本体なので除く。レア小役の違和感・告知も除く）
  // （HP バトルの攻防 hp・継続チャレンジの 7テンパイ は場面の本体なので除く）
  const chainStop = ctx.mode === 'decide' ? [] : ['stop1', 'stop2', 'stop3'].flatMap(t => sc[t]).filter(s => !['rareSign', 'hp', 'sevenTenpai'].includes(s.type) && !s.announce);
  if (chainStop.length) assert.ok(heat >= 3, 'heat ' + heat + ' で停止ごとの演出: ' + chainStop.map(s => s.type).join(','));
  for (const s of steps(sc)) {
    if (s.type === 'reelDelay' || s.type === 'reelDark') assert.ok(heat >= 3, s.type + ' heat ' + heat);
    if (s.type === 'reelHold') assert.ok(heat >= 4, 'reelHold heat ' + heat);
  }
  // 弱い予告（停止ごとの発展なし）はレバーで軽いもの1つまで
  if (!chainStop.length && ['normal', 'zencho'].includes(ctx.mode) && !(ctx.cue || {}).battle) {
    const light = sc.lever.filter(s => ['telop', 'serif', 'flash', 'zenchoAura', 'stepup', 'tint'].includes(s.type) && !s.announce);
    assert.ok(light.length <= 1, 'lever light ' + light.map(s => s.type).join(','));
  }
  if (sc.announce === 'nextLever') assert.ok(sc.next.length > 0);
  else assert.equal(sc.next.length, 0);
  if (sc.announce) assert.ok(win);
}

test('winOf: 告知すべき当選', () => {
  for (const r of ['at', 'cz', 'cz_win', 'continue']) assert.equal(S.winOf({ reveal: r }, []), true, r);
  for (const r of ['fake', 'cz_lose', 'end', 'ending', null]) assert.equal(S.winOf({ reveal: r }, []), false, String(r));
  assert.equal(S.winOf({ reveal: null }, [{ type: 'at_start', ceiling: true }]), true);
  assert.equal(S.winOf(undefined, undefined), false);
});

// cue と events の組み合わせ（場面ごと）
function variants(mode) {
  const v = [{ cue: {}, events: [] }];
  if (mode === 'normal' || mode === 'zencho') {
    for (const b of [1, 2, 3]) v.push({ cue: { battle: b, enemy: 2 }, events: [] });
    for (const battle of [null, 4]) {
      v.push({ cue: { battle, enemy: 3, reveal: 'at', push: 3 }, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] });
      v.push({ cue: { battle, enemy: 1, reveal: 'at', push: 5 }, events: [{ type: 'kiwami_up', reason: 'freeze' }, { type: 'at_start', kiwami: true, freeze: true, ceiling: false }] });
      v.push({ cue: { battle, enemy: 2, reveal: 'cz', push: 2 }, events: [{ type: 'cz_start' }] });
      v.push({ cue: { battle, enemy: 3, reveal: 'fake', push: 1 }, events: [] });
    }
    v.push({ cue: { stage: 'zencho' }, events: [] });
    v.push({ cue: {}, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: true }] });
  }
  if (mode === 'cz') {
    v.push({ cue: { reveal: 'cz_win', push: 4 }, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] });
    v.push({ cue: { reveal: 'cz_lose', push: 1 }, events: [] });
  }
  if (mode === 'decide') {
    for (const g of [10, 20, 30, 50, 100, 300]) v.push({ cue: {}, events: [{ type: 'uwanose', games: g, phase: 'decide' }] });
    v.push({ cue: {}, events: [{ type: 'uwanose', games: 50, phase: 'decide' }, { type: 'decide_end', games: 120 }] });
    v.push({ cue: {}, events: [{ type: 'decide_end', games: 70 }] });
  }
  if (mode === 'at') {
    v.push({ cue: {}, events: [{ type: 'uwanose', games: 30, phase: 'at' }] });
    v.push({ cue: {}, events: [{ type: 'kiwami_up', reason: 'chance' }] });
    for (const bg of [1, 2, 3, 4, 5]) v.push({ cue: { bg }, events: [{ type: 'challenge_start' }] });
    v.push({ cue: { reveal: 'ending' }, events: [{ type: 'ending' }, { type: 'at_end', sets: 3, gain: 2400 }] });
  }
  if (mode === 'challenge') {
    v.push({ cue: { sevens: 2 }, events: [{ type: 'seven', count: 2, got: 5 }], challenge: { left: 5, got: 3 } });
    v.push({ cue: { sevens: 0 }, events: [{ type: 'seven', count: 0, got: 6 }], challenge: { left: 2, got: 6 } });
    v.push({ cue: { sevens: 1, reveal: 'continue', push: 3 }, events: [{ type: 'seven', count: 1, got: 7 }, { type: 'continue', reversal: false, kiwami: false }], challenge: { left: 4, got: 6 } });
    v.push({ cue: { sevens: 3, sevenLine: true, reveal: 'continue', push: 4 }, events: [{ type: 'seven', count: 3, got: 7 }, { type: 'kiwami_up', reason: 'reversal' }, { type: 'continue', reversal: true, kiwami: true }], challenge: { left: 1, got: 4 } });
    v.push({ cue: { sevens: 1, reveal: 'end', push: 2 }, events: [{ type: 'seven', count: 1, got: 5 }, { type: 'at_end', sets: 1, gain: 100 }], challenge: { left: 1, got: 4 } });
    v.push({ cue: { sevens: 0, reveal: 'ending' }, events: [{ type: 'seven', count: 0, got: 2 }, { type: 'ending' }] });
  }
  return v;
}

test('あらゆる mode・heat・小役・cue の組み合わせで例外が出ず、規則を守る', () => {
  const rng = seeded(1);
  let n = 0;
  for (const mode of MODES) for (const v of variants(mode)) for (let heat = 0; heat <= 5; heat++) {
    // 虹（5）はエンジン上、真実が当たりのときだけ。ここでは外れの heat 5 も試す（確定は win でしか出ないこと）
    for (const koyaku of KOYAKU) for (const kiwami of [false, true]) for (const navi of [null, [2, 0, 1]]) for (let k = 0; k < 4; k++) {
      const cue = Object.assign({ heat, stage: mode === 'zencho' ? 'zencho' : 'day' }, v.cue);
      const ctx = { mode, stage: cue.stage, heat, koyaku, cue, events: v.events, navi, kiwami, challenge: v.challenge || null, cz: mode === 'cz' ? { left: 3 } : null };
      check(S.build(ctx, rng), ctx);
      n++;
    }
  }
  assert.ok(n > 10000, String(n));
  // 壊れた入力でも落ちない
  for (const bad of [undefined, {}, { mode: 'xxx', heat: 99 }, { mode: 'decide', events: null, cue: null }, { mode: 'challenge', heat: -3, cue: { push: 9 } }]) {
    const sc = S.build(bad, Math.random);
    for (const t of ALL) assert.ok(Array.isArray(sc[t]));
  }
});

test('確定演出（rainbow/blackout/freeze/kyuin/revive）は win のときだけ。win なら必ず告知がある', () => {
  const rng = seeded(2);
  const counts = {};
  for (let i = 0; i < 20000; i++) {
    const win = rng() < 0.5, heat = Math.floor(rng() * 6), battle = rng() < 0.3 ? 4 : null;
    const cue = { heat, battle, enemy: 2, reveal: win ? 'at' : 'fake', push: heat };
    const events = win ? [{ type: 'at_start', kiwami: false, freeze: rng() < 0.1, ceiling: false }] : [];
    const sc = S.build({ mode: 'normal', stage: 'zencho', heat, koyaku: 'miss', cue, events }, rng);
    const types = steps(sc).map(s => s.type);
    if (!win) assert.ok(!types.some(t => S.CONFIRM.includes(t)), types.join(','));
    else {
      assert.ok(sc.announce, 'win なのに告知なし');
      assert.ok(types.includes('rainbow'));
      counts[sc.announce] = (counts[sc.announce] || 0) + 1;
      if (types.includes('revive')) counts.revive = (counts.revive || 0) + 1;
    }
  }
  assert.ok(counts.revive > 0, '復活が出ない');
});

test('告知のタイミング: 第3停止 35 / 後告知 50 / バトル 15（バトルがあるときだけ。ないときは 35:50 に正規化）', () => {
  const rng = seeded(3);
  const tally = (battle) => {
    const c = { stop3: 0, nextLever: 0, battle: 0 }, N = 20000;
    for (let i = 0; i < N; i++) {
      const cue = { heat: 3, battle, enemy: 1, reveal: 'at', push: 3 };
      c[S.build({ mode: 'normal', stage: 'zencho', heat: 3, koyaku: 'miss', cue, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] }, rng).timing]++;
    }
    return { stop3: c.stop3 / N, nextLever: c.nextLever / N, battle: c.battle / N };
  };
  const b = tally(4);
  assert.ok(Math.abs(b.stop3 - 0.35) < 0.02 && Math.abs(b.nextLever - 0.50) < 0.02 && Math.abs(b.battle - 0.15) < 0.02, JSON.stringify(b));
  const nb = tally(null);
  assert.equal(nb.battle, 0);
  assert.ok(Math.abs(nb.stop3 - 0.412) < 0.02 && Math.abs(nb.nextLever - 0.588) < 0.02, JSON.stringify(nb));
});

test('バトルの勝ち: このゲームは勝利（KO・勝利！）まで、AT確定・CZ突入は次のレバー（2 段階・復活は使わない）', () => {
  const rng = seeded(31);
  for (let i = 0; i < 3000; i++) {
    const heat = 2 + Math.floor(rng() * 4), cz = rng() < 0.4;
    const cue = { heat, battle: 4, enemy: 2, reveal: cz ? 'cz' : 'at', push: heat };
    const events = cz ? [{ type: 'cz_start' }] : [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }];
    const sc = S.build({ mode: 'normal', stage: 'zencho', heat, koyaku: 'miss', cue, events }, rng);
    assert.equal(sc.announce, 'nextLever');
    assert.ok(!sc.after.some(s => s.type === 'rainbow'));
    assert.ok(sc.next.some(s => s.type === 'rainbow' && (cz ? /CZ/ : /AT/).test(s.text)));
    assert.ok(!sc.next.some(s => s.type === 'revive') && !sc.after.some(s => s.type === 'revive'));
    const fin = sc.after.filter(s => s.type === 'battle' && s.phase === 'finish');
    assert.equal(fin.length, 1); assert.equal(fin[0].result, 'win');
    assert.ok(sc.after.some(s => s.type === 'telop' && s.text === '勝利！'));
  }
});

test('後告知: next に復活・確定があり、次のレバーで再生できる', () => {
  const rng = seeded(4);
  let seen = 0;
  for (let i = 0; i < 2000; i++) {
    const sc = S.build({ mode: 'normal', stage: 'zencho', heat: 2, koyaku: 'miss', cue: { heat: 2, reveal: 'cz', push: 2 }, events: [{ type: 'cz_start' }] }, rng);
    if (sc.announce !== 'nextLever') continue;
    seen++;
    assert.ok(sc.next.some(s => s.type === 'rainbow' && /CZ/.test(s.text)));
    assert.ok(!sc.after.some(s => s.type === 'rainbow'));
  }
  assert.ok(seen > 300);
});

test('決定フェーズ: 上乗せがあるときだけ uwanose ステップ（量・大きさ付き）', () => {
  const rng = seeded(5);
  for (let i = 0; i < 5000; i++) {
    const g = [0, 0, 0, 10, 20, 30, 50, 100, 300][Math.floor(rng() * 9)];
    const heat = Math.floor(rng() * 6), kiwami = rng() < 0.3;
    const events = g ? [{ type: 'uwanose', games: g, phase: 'decide' }] : [];
    const sc = S.build({ mode: 'decide', heat, koyaku: 'bell', cue: { heat }, events, navi: [0, 1, 2], kiwami }, rng);
    const ups = steps(sc).filter(s => s.type === 'uwanose');
    if (g) {
      assert.equal(ups.length, 1);
      assert.equal(ups[0].amount, g);
      assert.equal(ups[0].size, { 10: 'xs', 20: 's', 30: 'm', 50: 'l', 100: 'xl', 300: 'max' }[g]);
      if (kiwami) assert.ok(ups[0].color >= 4);
      if (g >= 50) assert.ok(ups[0].shake);
    } else assert.equal(ups.length, 0);
    assert.ok(sc.lever.some(s => s.type === 'orb' && s.phase === 'appear'));
    assert.ok(steps(sc).some(s => s.type === 'orb' && s.phase === 'break'));
    assert.ok(sc.lever.some(s => s.type === 'navi'));
  }
  const end = S.build({ mode: 'decide', heat: 1, cue: { heat: 1 }, events: [{ type: 'decide_end', games: 85 }] }, rng);
  assert.equal(end.after.find(s => s.type === 'decideTotal').total, 85);
});

test('継続チャレンジ: 最終ゲームは PUSH、ラスト1G の煽り、逆転は reversal777、失敗は fail(remain)', () => {
  const rng = seeded(6);
  for (let i = 0; i < 2000; i++) {
    const heat = Math.floor(rng() * 6);
    const lose = S.build({ mode: 'challenge', heat, koyaku: 'miss', cue: { heat, sevens: 1, reveal: 'end', push: heat },
      events: [{ type: 'seven', count: 1, got: 5 }], challenge: { left: 1, got: 4 } }, rng);
    assert.ok(lose.lever.some(s => s.type === 'lastGame'));
    assert.equal(lose.after.some(s => s.type === 'push'), heat >= 3);   // 最終ゲームの PUSH は赤以上だけ
    assert.equal(lose.after.find(s => s.type === 'fail').remain, 2);
    assert.ok(lose.after.some(s => s.type === 'sevenFly' && s.count === 1));

    const rev = S.build({ mode: 'challenge', heat: 5, koyaku: 'miss', cue: { heat: 5, sevens: 3, sevenLine: true, reveal: 'continue', push: 5 },
      events: [{ type: 'seven', count: 3, got: 7 }, { type: 'continue', reversal: true, kiwami: false }], challenge: { left: 1, got: 4 } }, rng);
    const types = rev.after.map(s => s.type);
    assert.ok(types.indexOf('push') >= 0 && types.indexOf('push') < types.indexOf('reversal777'), types.join(','));
    assert.ok(types.includes('rainbow'));

    const early = S.build({ mode: 'challenge', heat, koyaku: 'bell', navi: [1, 0, 2], cue: { heat, sevens: 2, reveal: 'continue', push: heat },
      events: [{ type: 'seven', count: 2, got: 7 }, { type: 'continue', reversal: false, kiwami: false }], challenge: { left: 6, got: 5 } }, rng);
    assert.equal(early.after.some(s => s.type === 'push'), heat >= 3);
    assert.ok(early.after.some(s => s.type === 'rainbow'));
    assert.ok(!early.after.some(s => s.type === 'reversal777'));
    assert.ok(early.lever.some(s => s.type === 'sevenHeart' && s.n === 2));
    assert.ok(!early.lever.some(s => s.type === 'lastGame'));
  }
});

test('CZ: 帯と最終ゲームの PUSH、成功は告知・失敗は fail', () => {
  const rng = seeded(7);
  const win = S.build({ mode: 'cz', heat: 4, koyaku: 'cherry', cue: { heat: 4, reveal: 'cz_win', push: 4 }, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }], cz: { left: 4 } }, rng);
  assert.equal(win.lever[0].type, 'czBand');
  assert.equal(win.lever[0].left, 3);
  assert.ok(win.after.some(s => s.type === 'czPush'));
  assert.ok(win.after.some(s => s.type === 'rainbow' && /CZ成功/.test(s.text)));
  assert.equal(win.announce, 'stop3');
  const lose = S.build({ mode: 'cz', heat: 1, koyaku: 'miss', cue: { heat: 1, reveal: 'cz_lose', push: 1 }, events: [] }, rng);
  assert.ok(!lose.after.some(s => s.type === 'czPush'));                // 緑以下は PUSH なしで結果
  const hot = S.build({ mode: 'cz', heat: 3, koyaku: 'miss', cue: { heat: 3, reveal: 'cz_lose', push: 3 }, events: [] }, rng);
  assert.ok(hot.after.some(s => s.type === 'czPush' && s.color === 3 && s.decisive));
  assert.ok(lose.after.some(s => s.type === 'fail' && s.kind === 'cz'));
});

test('前兆バトル: 毎ゲーム battle、決着ゲームは PUSH → 勝敗', () => {
  const rng = seeded(8);
  for (let i = 0; i < 1000; i++) {
    for (const b of [1, 2, 3]) {
      const sc = S.build({ mode: 'normal', stage: 'zencho', heat: 2, koyaku: 'miss', cue: { heat: 2, battle: b, enemy: 3 }, events: [] }, rng);
      assert.equal(sc.lever[0].type, 'battle');
      assert.equal(sc.lever[0].enemy, 3);
    }
    const lose = S.build({ mode: 'normal', stage: 'zencho', heat: 3, koyaku: 'miss', cue: { heat: 3, battle: 4, enemy: 3, reveal: 'fake', push: 3 }, events: [] }, rng);
    assert.ok(lose.after.some(s => s.type === 'push'));
    assert.equal(lose.after[lose.after.length - 1].result, 'lose');
    // 緑以下の決着: PUSH なしで決着（battle finish）
    const cold = S.build({ mode: 'normal', stage: 'zencho', heat: 2, koyaku: 'miss', cue: { heat: 2, battle: 4, enemy: 3, reveal: 'fake', push: 2 }, events: [] }, rng);
    assert.ok(!cold.after.some(s => s.type === 'push'));
    assert.equal(cold.after[cold.after.length - 1].phase, 'finish');
  }
});

test('発展: 色は段階的に上がり、カットインは1→2→3（3回目は金）・後半発展や途中止まりもある', () => {
  const rng = seeded(9);
  let multi = 0, gold3 = 0, stall = 0, late = 0, N = 5000;
  for (let i = 0; i < N; i++) {
    const sc = S.build({ mode: 'normal', stage: 'day', heat: 4, koyaku: 'miss', cue: { heat: 4 }, events: [] }, rng);
    const chainColors = ['lever', 'stop1', 'stop2', 'stop3'].map(t => Math.max(-1, ...sc[t].filter(s => s.color != null).map(s => s.color)));
    const cut = steps(sc).filter(s => s.type === 'cutin').map(s => s.n);
    for (let k = 1; k < cut.length; k++) assert.ok(cut[k] > cut[k - 1], cut.join(','));
    if (cut.includes(3)) gold3++;
    if (!cut.length && chainColors.filter(c => c >= 0).length >= 3) multi++;
    const top = Math.max(...chainColors);
    if (top < 4) stall++;
    if (chainColors[3] === 4 && chainColors[2] >= 0 && chainColors[2] <= 2) late++;
  }
  assert.ok(multi / N > 0.3, 'multi ' + multi);
  assert.ok(gold3 > 0 && stall > 0 && late > 0, JSON.stringify({ gold3, stall, late }));
});

// エンジンで実際に回して、場面ごとの演出の頻度を測る
function simulate(modelId, games, seed) {
  const model = SPEC.MODELS[modelId], rng = seeded(seed), fx = seeded(seed + 1), srng = seeded(seed + 2);
  let st = Engine.initialState();
  const tally = {};
  const bump = (k, any) => { const t = tally[k] || (tally[k] = { n: 0, hit: 0 }); t.n++; if (any) t.hit++; };
  for (let i = 0; i < games; i++) {
    const before = Engine.publicState(st), hidden = st.mode;
    const r = Engine.spin(model, 6, st, rng, null, fx);
    const ctx = S.context(r, before);
    const sc = S.build(ctx, srng);
    check(sc, ctx);
    const any = S.hasAny(sc);
    const hasPush = sc.after.some(x => x.type === 'push' || x.type === 'czPush');
    const scene = hidden === 'normal' || hidden === 'zencho' ? hidden : hidden;
    if (['normal', 'zencho', 'cz', 'challenge'].includes(scene)) bump('push_' + scene, hasPush);
    if (r.cue.push != null) bump('push_decisive_' + (hidden === 'zencho' && r.cue.battle ? 'battle' : hidden), hasPush);
    const win = S.winOf(r.cue, r.events);
    const stopFx = ['stop1', 'stop2', 'stop3'].some(t => sc[t].some(x => x.type !== 'rareSign'));
    const leverOnly = any && !stopFx && !sc.after.length && sc.lever.length > 0;
    if (hidden === 'normal') {
      bump('normal', any);
      bump('normalCutin', steps(sc).some(x => x.type === 'cutin'));
      bump('normalMultiStop', stopFx);
      bump('normalLeverOnly', leverOnly);
      if (!win && r.cue.heat === 0) bump('normalHeat0Loss', any);
    }
    if (hidden === 'zencho') { bump('zencho', any); bump('zenchoMultiStop', stopFx && !r.cue.battle); if (!r.cue.battle) bump('zenchoNoBattle', any); }
    if (['cz', 'decide', 'at', 'challenge'].includes(hidden)) bump(hidden, any);
    st = r.pendingStop ? Engine.settleStop(model, 6, r.state, r.navi || null, rng).state : r.state;
  }
  const rate = {};
  for (const k in tally) rate[k] = { n: tally[k].n, rate: +(tally[k].hit / tally[k].n).toFixed(3) };
  return rate;
}

test('頻度（エンジンで回して測る）: 通常時 約35%・heat0 の外れ 25〜35%・前兆中 約70%・AT/CZ 中は毎ゲーム', () => {
  for (const [m, seed] of [['A', 11], ['B', 12]]) {
    const r = simulate(m, 60000, seed);
    assert.ok(r.normal.rate >= 0.30 && r.normal.rate <= 0.40, m + ' normal ' + JSON.stringify(r.normal));
    assert.ok(r.normalHeat0Loss.rate >= 0.25 && r.normalHeat0Loss.rate <= 0.35, m + ' heat0 ' + JSON.stringify(r.normalHeat0Loss));
    // 前兆中はバトル（毎ゲーム攻防・前兆のゲームの 約25〜30%）が最大 20G と長いので高め（実測 A 約0.76・B 約0.79。
    // 上限 0.86 ≒ バトルのないゲームの上限 0.80 × 7 割 + バトル 3 割）。バトルのないゲームだけなら従来どおり 62〜80%
    assert.ok(r.zencho.rate >= 0.62 && r.zencho.rate <= 0.86, m + ' zencho ' + JSON.stringify(r.zencho));
    assert.ok(r.zenchoNoBattle.rate >= 0.62 && r.zenchoNoBattle.rate <= 0.80, m + ' zencho (no battle) ' + JSON.stringify(r.zenchoNoBattle));
    // 停止ごとの発展は熱いゲームだけ（通常時 2.5〜8%。熱いゲームの一部はカットイン（レバー）になる）。ほとんどはレバーだけの軽い予告
    assert.ok(r.normalMultiStop.rate >= 0.025 && r.normalMultiStop.rate <= 0.08, m + ' multi ' + JSON.stringify(r.normalMultiStop));
    // PUSH はアツいときだけ: 通常時 1% 未満、決着のゲームでも半分以下
    assert.ok(r.push_normal.rate < 0.01, m + ' push normal ' + JSON.stringify(r.push_normal));
    for (const k of Object.keys(r).filter(k => k.startsWith('push_decisive_'))) assert.ok(r[k].rate <= 0.65, m + ' ' + k + ' ' + JSON.stringify(r[k]));
    assert.ok(r.normalLeverOnly.rate > 2.5 * r.normalMultiStop.rate, m + ' leverOnly ' + JSON.stringify(r.normalLeverOnly));
    for (const k of ['cz', 'decide', 'at', 'challenge']) if (r[k]) assert.equal(r[k].rate, 1, m + ' ' + k);
    // カットインは通常時の 約2〜4%
    assert.ok(r.normalCutin.rate >= 0.017 && r.normalCutin.rate <= 0.04, m + ' cutin ' + JSON.stringify(r.normalCutin));
  }
});

test('context: spin の応答と回す前の state から ctx を作る', () => {
  const ctx = S.context({ koyaku: 'bell', navi: [1, 2, 0], cue: { heat: 3, push: 3, enemy: 2, bg: 4 }, events: [{ type: 'seven', count: 1, got: 3 }] },
    { mode: 'challenge', stage: 'day', kiwami: true, challenge: { left: 4, got: 2 } });
  assert.equal(ctx.mode, 'challenge');
  assert.equal(ctx.heat, 3);
  assert.equal(ctx.push, 3);
  assert.deepEqual(ctx.challenge, { left: 4, got: 2 });
  assert.equal(ctx.kiwami, true);
});

test('PUSH は当たりのゲームでも出る（押した後に告知）。PUSH があればキュインは第3停止に来ない', () => {
  const rng = seeded(13);
  let winPush = 0;
  for (let i = 0; i < 4000; i++) {
    // 天井（前兆なし・cue.push なし）: 全停止後の PUSH が出ることがある
    const sc = S.build({ mode: 'normal', stage: 'day', heat: 4, koyaku: 'miss', cue: { heat: 4 }, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: true }] }, rng);
    const a = sc.after.map(s => s.type);
    if (a.includes('push')) {
      winPush++;
      assert.ok(!sc.stop3.some(s => s.type === 'kyuin'));
      if (sc.announce !== 'nextLever') assert.ok(a.indexOf('push') < a.indexOf('rainbow'), a.join(','));
    }
    // 前兆の決着（cue.push あり）の当たり: 決着の PUSH → 告知
    const z = S.build({ mode: 'normal', stage: 'zencho', heat: 3, koyaku: 'miss', cue: { heat: 3, reveal: 'at', push: 3 }, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] }, rng);
    const za = z.after.map(s => s.type);
    assert.ok(za.includes('push') && z.after.find(s => s.type === 'push').decisive);
    assert.ok(!z.stop3.some(s => s.type === 'kyuin'));
    if (z.announce !== 'nextLever') assert.ok(za.indexOf('push') < za.indexOf('rainbow'), za.join(','));
  }
  assert.ok(winPush > 120, String(winPush));   // 夜はカットイン（PUSH なし）が増える
});

test('音と文字: gako は gako の音・継続は continue の音・虹の予告は告知前に行き先を書かない', () => {
  const rng = seeded(14);
  let gako = 0;
  for (let i = 0; i < 3000; i++) {
    const sc = S.build({ mode: 'normal', stage: 'day', heat: 2, koyaku: 'miss', cue: { heat: 2 }, events: [{ type: 'at_start', kiwami: false, freeze: false, ceiling: true }] }, rng);
    for (const s of steps(sc)) if (s.type === 'kyuin') { assert.equal(s.sound, s.variant === 'gako' ? 'gako' : 'kyuin'); if (s.variant === 'gako') gako++; }
    const cont = S.build({ mode: 'challenge', heat: 3, koyaku: 'miss', cue: { heat: 3, sevens: 2, reveal: 'continue', push: 3 }, events: [{ type: 'seven', count: 2, got: 7 }, { type: 'continue', reversal: false, kiwami: false }], challenge: { left: 5, got: 5 } }, rng);
    assert.equal(cont.after.find(s => s.type === 'rainbow').sound, 'continue');
    // 前兆中（まだ告知しない）の虹: 行き先を書かない
    const pre = S.build({ mode: 'normal', stage: 'zencho', heat: 5, koyaku: 'miss', cue: { heat: 5, stage: 'zencho' }, events: [] }, rng);
    for (const s of steps(pre)) if (s.text) assert.ok(!/確定|CZ|AT/.test(s.text), s.text);
    // CZ に行く前兆の決着（告知するゲーム）: 「CZ確定！！」
    const cz = S.build({ mode: 'normal', stage: 'zencho', heat: 5, koyaku: 'miss', cue: { heat: 5, reveal: 'cz', push: 5 }, events: [{ type: 'cz_start' }] }, rng);
    for (const s of steps(cz)) if (s.text && !s.announce && s.color === 5) assert.equal(s.text, 'CZ確定！！');
  }
  assert.ok(gako > 0);
});

test('AT 中のベル・リプレイ・ハズレには予告を出さない（上乗せ・昇格・レア役のときだけ）', () => {
  const rng = seeded(15);
  const TEASER = ['telop', 'serif', 'cutin', 'flash', 'tint', 'stepup', 'reelDelay', 'reelDark', 'reelHold', 'leverSound', 'push'];
  const teasers = sc => steps(sc).filter(s => TEASER.includes(s.type) && !s.announce);
  for (let i = 0; i < 3000; i++) for (const mode of ['at', 'decide', 'challenge']) for (const koyaku of ['bell', 'replay', 'miss']) {
    const heat = Math.floor(rng() * 6);
    const ev = mode === 'decide' ? []  // 上乗せのある決定フェーズは「後乗せ！？」などの上乗せの流れを出してよい
      : mode === 'challenge' ? [{ type: 'seven', count: 1, got: 3 }] : [];
    const sc = S.build({ mode, heat, koyaku, cue: { heat, sevens: mode === 'challenge' ? 1 : 0 }, events: ev, navi: koyaku === 'bell' ? [0, 1, 2] : null, challenge: mode === 'challenge' ? { left: 6, got: 2 } : null }, rng);
    assert.deepEqual(teasers(sc).map(s => s.type), [], mode + ' ' + koyaku + ' heat ' + heat);
    if (koyaku === 'bell') assert.ok(sc.lever.some(s => s.type === 'navi'));
  }
  // 上乗せ・昇格のあるゲームは発展する（熱さが赤以上なら必ず何か）
  let shown = 0;
  for (let i = 0; i < 2000; i++) {
    const heat = 3 + Math.floor(rng() * 3);
    const ev = rng() < 0.5 ? [{ type: 'uwanose', games: 30, phase: 'at' }] : [{ type: 'kiwami_up', reason: 'chance' }];
    const sc = S.build({ mode: 'at', heat, koyaku: 'chance', cue: { heat }, events: ev }, rng);
    if (teasers(sc).length) shown++;
    assert.ok(sc.after.some(s => s.type === 'uwanose' || s.type === 'kiwamiGrand'));
  }
  assert.equal(shown, 2000);
  // レア小役だけ: 違和感＋軽い予告1つまで（停止ごとの発展なし）
  for (let i = 0; i < 2000; i++) {
    const heat = Math.floor(rng() * 6);
    const sc = S.build({ mode: 'at', heat, koyaku: 'cherry', cue: { heat }, events: [] }, rng);
    assert.ok(sc.stop1.some(s => s.type === 'rareSign'));
    assert.ok(teasers(sc).length <= 1 && teasers(sc).every(s => s.at === 'lever'));
  }
});

test('継続チャレンジ: 復活は使わず、7 に関係する演出と決着だけ', () => {
  const rng = seeded(16);
  const ALLOWED = ['counter', 'remain', 'lastGame', 'sevenFly', 'challengeStart', 'push', 'continue', 'reversal777', 'rainbow', 'fail', 'ending', 'navi', 'kiwamiUp', 'kiwamiGrand',
                   'sevenRoulette', 'sevenTenpai', 'sevenHeart', 'sevenRain', 'bonusStart', 'bonusSeven', 'bonusEnd', 'meterOverflow', 'naviHidden'];
  let wins = 0;
  for (let i = 0; i < 4000; i++) {
    const heat = Math.floor(rng() * 6), koyaku = KOYAKU[Math.floor(rng() * KOYAKU.length)];
    const kind = Math.floor(rng() * 5), count = Math.floor(rng() * 4);
    let cue = { heat, sevens: count }, events = [{ type: 'seven', count, got: 3 + count }], challenge = { left: 5, got: 3 };
    if (kind === 1) { cue = { heat, sevens: 2, reveal: 'continue', push: heat }; events = [{ type: 'seven', count: 2, got: 7 }, { type: 'continue', reversal: false, kiwami: false }]; challenge = { left: 4, got: 5 }; }
    if (kind === 2) { cue = { heat, sevens: 3, sevenLine: true, reveal: 'continue', push: heat }; events = [{ type: 'seven', count: 3, got: 7 }, { type: 'continue', reversal: true, kiwami: false }]; challenge = { left: 1, got: 4 }; }
    if (kind === 3) { cue = { heat, sevens: 1, reveal: 'end', push: heat }; events = [{ type: 'seven', count: 1, got: 5 }]; challenge = { left: 1, got: 4 }; }
    if (kind === 4) { cue = { heat, sevens: 1, reveal: 'continue', push: heat }; events = [{ type: 'seven', count: 1, got: 7 }, { type: 'kiwami_up', reason: 'reversal' }, { type: 'continue', reversal: false, kiwami: true }]; challenge = { left: 2, got: 6 }; }
    const sc = S.build({ mode: 'challenge', heat, koyaku, cue, events, navi: koyaku === 'bell' ? [2, 1, 0] : null, challenge }, rng);
    const types = steps(sc).map(s => s.type);
    assert.ok(!types.includes('revive'), '復活が出た: ' + types.join(','));
    for (const t of types) assert.ok(ALLOWED.includes(t), 'チャレンジ中に ' + t);
    if (kind === 1 || kind === 2 || kind === 4) { wins++; assert.ok(types.includes('rainbow')); }
  }
  assert.ok(wins > 1000);
});

module.exports = { simulate };

// ── HP バトル（サーバーの cue.battleTurn を見せる）─────────────────────
const Battle = require('../js/slot-battle');
// エンジンと同じやり方で battleTurn 付きの cue を作り、games ゲーム分 build する
function runBattle(rng, { heat, enemy, koyakus, win, games = 4 }) {
  let bs = Battle.start(enemy, rng);
  const out = [];
  for (let b = 1; b <= games; b++) {
    const koyaku = koyakus[(b - 1) % koyakus.length];
    const bt = Battle.turn(bs, { win, gamesLeftIncludingThis: games - b + 1, koyaku, heat }, rng);
    bs = bt.next;
    const cue = { heat, battle: b, enemy, battleTurn: { exchanges: bt.exchanges, after: bt.after, hp: { me: bs.me, meMax: bs.meMax, en: bs.en, enMax: bs.enMax } } };
    if (b === games) { cue.battleFinal = true; cue.reveal = win ? 'at' : 'fake'; cue.push = heat; }
    const events = b === games && win ? [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] : [];
    const ctx = { mode: 'normal', stage: 'zencho', heat, koyaku, cue, events };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    out.push({ sc, bt, cue });
  }
  return out;
}
const hpSteps = sc => ['stop1', 'stop2', 'stop3'].flatMap(t => sc[t].filter(s => s.type === 'hp').map(s => Object.assign({ at: t }, s)));

test('HP バトル: 停止ごとの攻防はサーバーの exchanges そのまま（止まらない）。HP の前後がつながる', () => {
  const rng = seeded(41);
  for (let i = 0; i < 600; i++) {
    const games = 3 + (i % 4);
    const g = runBattle(rng, { heat: i % 6 === 5 ? 4 : i % 5, enemy: 1 + (i % 3), koyakus: KOYAKU.slice(i % 6).concat(KOYAKU), win: i % 2 === 0, games });
    let prev = null;
    for (const { sc, bt } of g) {
      const h = hpSteps(sc);
      const ex = ['stop1', 'stop2', 'stop3'].flatMap(t => bt.exchanges[t].map(e => ({ at: t, e })));
      assert.deepEqual(h.map(s => s.at), ex.map(x => x.at));
      h.forEach((s, k) => {
        assert.equal(s.block, false);   // リールは止める
        assert.equal(s.lock, true);     // 攻防を見せ終わるまで次の停止は押せない
        assert.equal(s.who, ex[k].e.who === 'enemy' ? 'enemy' : ex[k].e.who);
        if (ex[k].e.element) assert.equal(s.element, ex[k].e.element);
        assert.deepEqual(s.hits, ex[k].e.hits);
        assert.equal(s.to.me, ex[k].e.hp.me); assert.equal(s.to.enemy, ex[k].e.hp.en);
        if (k) assert.deepEqual(s.from, h[k - 1].to);
      });
      const lv = sc.lever.find(s => s.type === 'battle');
      if (prev) { assert.equal(lv.hp.me, prev.me); assert.equal(lv.hp.enemy, prev.en); }   // ゲームをまたいで HP がつながる
      prev = bt.next;
    }
  }
});

test('HP バトル: 決着の KO は全停止後の battle finish（PUSH の後）。勝ち = 敵 0・負け = こちら 0。バトルの長さは見せない', () => {
  const rng = seeded(42);
  for (let i = 0; i < 1500; i++) {
    const heat = i % 6, win = heat === 5 ? true : rng() < 0.5, games = 3 + Math.floor(rng() * 4);
    const koyakus = [0, 1, 2, 3, 4, 5].map(() => KOYAKU[Math.floor(rng() * KOYAKU.length)]);
    const g = runBattle(rng, { heat, enemy: 1 + (i % 3), koyakus, win, games });
    for (let b = 0; b < games - 1; b++) {
      assert.ok(!g[b].sc.after.some(s => s.type === 'battle' && s.phase === 'finish'));
      const lv = g[b].sc.lever.find(s => s.type === 'battle');
      assert.equal(lv.phase, b === 0 ? 'start' : 'round');
    }
    const last = g[games - 1].sc;
    assert.equal(last.lever.find(s => s.type === 'battle').phase, games === 1 ? 'start' : 'final');
    const fin = last.after.filter(s => s.type === 'battle' && s.phase === 'finish');
    assert.equal(fin.length, 1);
    assert.equal(fin[0].result, win ? 'win' : 'lose');
    if (win) { assert.equal(fin[0].to.enemy, 0); assert.ok(fin[0].to.me > 0); } else { assert.equal(fin[0].to.me, 0); assert.ok(fin[0].to.enemy > 0); }
    // 決着の一撃: 減った HP（dealt）= 残り HP。乱数のダメージ（hits）はそれ以上でよい（オーバーキルを見せる）
    assert.equal(fin[0].dealt, win ? fin[0].from.enemy : fin[0].from.me);
    assert.ok(fin[0].hits.reduce((a, x) => a + x, 0) >= fin[0].dealt);
    const pi = last.after.findIndex(s => s.type === 'push' && s.decisive);
    if (pi >= 0) assert.ok(last.after.indexOf(fin[0]) > pi);
  }
});

test('HP バトル: battleTurn がない古い応答では攻防を出さない（例外なし）', () => {
  const rng = seeded(43);
  for (const b of [1, 2, 3, 4]) {
    const sc = S.build({ mode: 'normal', stage: 'zencho', heat: 3, koyaku: 'miss', cue: { heat: 3, battle: b, enemy: 2 }, events: [] }, rng);
    assert.equal(hpSteps(sc).length, 0);
    assert.equal(sc.lever[0].type, 'battle');
  }
});

// ── 7 集めの演出 ──────────────────────────────────────────
function challengeCase(rng, heat) {
  const got = Math.floor(rng() * 7), left = 1 + Math.floor(rng() * 8);
  const count = Math.min(3, 7 - got, Math.floor(rng() * 4));
  const gotAfter = Math.min(7, got + count), last = left === 1, done = gotAfter >= 7 || last;
  const win = done && (gotAfter >= 7 || (heat === 5) || rng() < 0.5) && gotAfter >= 7;
  const cue = { heat, sevens: count };
  const events = [{ type: 'seven', count, got: gotAfter }];
  if (done) { cue.push = heat; cue.reveal = win ? 'continue' : 'end'; }
  if (win) events.push({ type: 'continue', reversal: false, kiwami: false });
  return { ctx: { mode: 'challenge', heat, koyaku: 'miss', cue, events, challenge: { left, got } }, count, got, gotAfter, last, win };
}

test('7集め: 7予告は 7 がそろわないゲームの約45%（止められない）。「？」が約45%、数を出すときは本当の数（ガセは多めに止まってから直すだけ）', () => {
  const rng = seeded(71);
  let n = 0, shown = 0, gase = 0, mystery = 0;
  for (let i = 0; i < 12000; i++) {
    const c = challengeCase(rng, Math.floor(rng() * 5));
    const sc = S.build(c.ctx, rng);
    const r = sc.lever.find(s => s.type === 'sevenRoulette');
    if (c.got + c.count >= 7) { assert.equal(r, undefined, '7 がそろうゲームで 7予告'); continue; }
    n++;
    if (!r) continue;
    shown++;
    assert.equal(r.block, true);
    if (c.last) assert.ok(r.mystery && r.count == null, JSON.stringify(r));   // ラスト1G は「？」
    if (r.mystery) { mystery++; assert.equal(r.count, null); assert.equal(r.gase, undefined); }
    else {
      assert.equal(r.count, c.count);
      if (r.gase != null) { gase++; assert.ok(r.gase > c.count && r.gase <= 3, JSON.stringify(r)); }
    }
  }
  assert.ok(Math.abs(shown / n - 0.45) < 0.03, 'rate ' + shown / n);
  assert.ok(Math.abs(mystery / shown - 0.45) < 0.05, 'mystery ' + mystery / shown);
  assert.ok(gase > 50);
});

test('7集め: 集めた 7 の色は熱さ。虹はこのゲームで継続するときだけ', () => {
  const rng = seeded(72);
  let rainbow = 0;
  for (let i = 0; i < 6000; i++) {
    const heat = Math.floor(rng() * 6);
    const c = challengeCase(rng, heat);
    if (heat === 5 && !c.win) continue;                      // 虹の熱さは継続のときだけ（エンジンが保証）
    const sc = S.build(c.ctx, rng);
    for (const f of sc.after.filter(s => s.type === 'sevenFly')) {
      assert.ok(f.color >= 0 && f.color <= heat, JSON.stringify(f));
      if (f.color === 5) { rainbow++; assert.ok(c.win, '継続しないのに虹の 7'); }
      if (!c.win) assert.ok(f.color <= 4);
    }
  }
  assert.ok(rainbow > 0);
});

test('7集め: テンパイは 7 があるゲームの停止ごと・鼓動は 5/6 個・7の雨は熱い 0 個のゲームだけ・ラスト1G は逆転か「あと N 個」', () => {
  const rng = seeded(73);
  let rain = 0, heart = 0;
  for (let i = 0; i < 6000; i++) {
    const heat = Math.floor(rng() * 5);
    const c = challengeCase(rng, heat);
    const sc = S.build(c.ctx, rng);
    for (const t of ['stop1', 'stop2', 'stop3']) assert.equal(sc[t].some(s => s.type === 'sevenTenpai'), c.count > 0, t);
    const h = sc.lever.find(s => s.type === 'sevenHeart');
    if (h) { heart++; assert.ok(c.got >= 5 && c.got <= 6 && !c.last); assert.equal(h.n, 7 - c.got); }
    const rn = sc.stop3.find(s => s.type === 'sevenRain');
    if (rn) { rain++; assert.ok(heat >= 3 && c.count === 0 && !c.last); assert.equal(rn.block, true); }   // 見せ終わるまで最後のリールは止まらない
    const lg = sc.lever.find(s => s.type === 'lastGame');
    if (c.last) {
      assert.ok(lg);
      if (c.got <= 4) { assert.equal(lg.reversal, true); assert.match(lg.sub, /7-7-7/); }
      else { assert.equal(lg.reversal, false); assert.equal(lg.sub, 'あと ' + (7 - c.got) + ' 個！'); }
    } else assert.ok(!lg);
  }
  assert.ok(rain > 50 && heart > 200, rain + ' ' + heart);
});

test('7の雨（レバー）: 7 が来るゲームで多く、0 個のゲームはまれ（熱いときだけ）。ルーレット・第3停止の雨と同じゲームには出さない・止められない', () => {
  const rng = seeded(74);
  const t = { hit: { n: 0, rain: 0 }, zero: { n: 0, rain: 0 }, zeroHot: { n: 0, rain: 0 } };
  for (let i = 0; i < 30000; i++) {
    const heat = Math.floor(rng() * 5);
    const c = challengeCase(rng, heat);
    const sc = S.build(c.ctx, rng);
    const lv = sc.lever.filter(s => s.type === 'sevenRain'), s3 = sc.stop3.filter(s => s.type === 'sevenRain');
    assert.ok(lv.length <= 1);
    if (lv.length) {
      assert.equal(lv[0].block, true);
      assert.ok(!sc.lever.some(s => s.type === 'sevenRoulette'), 'ルーレットと雨が同じレバー');
      assert.equal(s3.length, 0, 'レバーと第3停止の雨が両方');
      assert.ok(c.got + c.count < 7, '7 個に届くゲームで雨');
      assert.ok(lv[0].color <= heat);
      if (c.count === 0) assert.ok(heat >= 3);
    }
    if (c.got + c.count >= 7) continue;
    const k = c.count >= 1 ? 'hit' : 'zero';
    t[k].n++; if (lv.length) t[k].rain++;
    if (k === 'zero' && heat >= 3) { t.zeroHot.n++; if (lv.length) t.zeroHot.rain++; }
  }
  const r = k => t[k].rain / t[k].n;
  assert.ok(r('hit') > 0.1, 'hit ' + r('hit'));
  assert.ok(r('zeroHot') <= 0.05, 'zero hot ' + r('zeroHot'));
  assert.ok(r('hit') > 6 * r('zero'), JSON.stringify(t));
});

// ── カットイン（レバーで 1〜2 回・2 回なら最後の停止で 3 回目）─────────────
test('カットイン: 熱さごとの回数の割合・3 回目は 2 回の後だけ・ライバルは 3 回目だけ・青以下は出ない', () => {
  const rng = seeded(81);
  const want = { 2: [0.85, 0.15, 0], 3: [0.40, 0.45, 0.15], 4: [0.10, 0.30, 0.60], 5: [0, 0, 1] };
  for (const heat of [0, 1, 2, 3, 4, 5]) {
    const cnt = [0, 0, 0], N = 20000; let any = 0;
    for (let i = 0; i < N; i++) {
      const win = heat === 5;
      const sc = S.build({ mode: 'normal', stage: 'day', heat, koyaku: 'miss', cue: { heat }, events: [], win }, rng);
      const cut = steps(sc).filter(s => s.type === 'cutin');
      if (heat <= 1) { assert.equal(cut.length, 0); continue; }
      if (!cut.length) continue;
      any++;
      const lever = cut.filter(s => s.at === 'lever'), third = cut.filter(s => s.n === 3);
      assert.ok(lever.length >= 1 && lever.length <= 2);
      if (third.length) { assert.equal(lever.length, 2); assert.equal(third[0].at, 'stop3'); assert.equal(third[0].block, true); }
      if (lever.length === 2) assert.equal(lever[1].color, lever[0].color + 1);
      for (const s of cut) { assert.equal(s.block, true); if (s.rival) assert.equal(s.n, 3); }
      cnt[third.length ? 2 : lever.length - 1]++;
    }
    if (heat <= 1) continue;
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(cnt[k] / any - want[heat][k]) < 0.03, 'heat ' + heat + ' ' + JSON.stringify(cnt));
  }
});

// ── ステージ ─────────────────────────────────────────────
test('ステージの切り替え: cue.stageChange があればレバーで stageChange（見せ終わるまで止められない・block）', () => {
  const rng = seeded(91);
  for (const dir of ['up', 'down', null]) for (let i = 0; i < 300; i++) {
    const heat = Math.floor(rng() * 5);
    const sc = S.build({ mode: 'normal', stage: 'day', heat, koyaku: 'miss', cue: { heat, stage: dir === 'up' ? 'evening' : 'day', stageChange: dir }, events: [] }, rng);
    const st = sc.lever.filter(s => s.type === 'stageChange');
    if (!dir) { assert.equal(st.length, 0); continue; }
    assert.equal(st.length, 1); assert.equal(st[0].dir, dir); assert.equal(st[0].block, true);
    assert.equal(st[0].from, 'day'); assert.equal(st[0].to, dir === 'up' ? 'evening' : 'day');
  }
});

test('ステージごとに出やすい演出: 昼はテロップ・セリフ、夕方は色変化・ステップアップ、夜はカットイン・リール演出（色の上限は同じ）', () => {
  const rng = seeded(92);
  const count = (stage, heat, N) => {
    const c = {};
    for (let i = 0; i < N; i++) {
      const ctx = { mode: 'normal', stage, heat, koyaku: 'miss', cue: { heat, stage }, events: [] };
      const sc = S.build(ctx, rng);
      check(sc, ctx);
      for (const s of steps(sc)) c[s.type] = (c[s.type] || 0) + 1;
    }
    return t => (c[t] || 0) / N;
  };
  const lowDay = count('day', 2, 20000), lowEve = count('evening', 2, 20000), lowNight = count('night', 2, 20000);
  assert.ok(lowDay('telop') + lowDay('serif') > lowEve('telop') + lowEve('serif'), 'day light');
  assert.ok(lowEve('tint') > lowDay('tint') && lowEve('tint') > lowNight('tint'), 'evening tint');
  const hiDay = count('day', 4, 15000), hiEve = count('evening', 4, 15000), hiNight = count('night', 4, 15000);
  assert.ok(hiEve('stepup') > hiDay('stepup'), 'evening stepup ' + hiEve('stepup') + ' ' + hiDay('stepup'));
  assert.ok(hiNight('cutin') > hiDay('cutin'), 'night cutin');
  assert.ok(hiNight('reelDark') + hiNight('reelHold') > hiDay('reelDark') + hiDay('reelHold'), 'night reel');
  assert.ok(hiDay('telop') > hiNight('telop') * 0.9, 'day telop');
});

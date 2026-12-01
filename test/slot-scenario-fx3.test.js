// 演出シナリオ（第3弾）: 引き戻しゾーン・再チャレンジ・決定フェーズ延長・ボタン色変化・図柄変化・リーチ目・ドラム式上乗せ・乱入・プレミア
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/slot-scenario');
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

// 共通の規則（test/slot-scenario.test.js の check の要点）
function check(sc, ctx) {
  const win = S.winOf(ctx.cue, ctx.events);
  const heat = ctx.heat != null ? ctx.heat : (ctx.cue || {}).heat || 0;
  for (const s of steps(sc)) {
    assert.ok(S.TYPES.includes(s.type), 'unknown type ' + s.type);
    if (S.CONFIRM.includes(s.type)) assert.ok(win, '確定演出が外れで出た: ' + s.type);
    if (s.color != null && !s.announce && !(s.type === 'cutin' && s.n === 3)) assert.ok(s.color <= heat, `${s.type}@${s.at} color ${s.color} > heat ${heat}`);
  }
  for (const t of ['lever', 'stop1', 'stop2', 'stop3']) for (const s of sc[t]) {
    assert.equal(s.block, ['reelDelay', 'reelHold', 'freeze', 'cutin', 'sevenRoulette', 'stageChange', 'phoneNotif', 'treasure', 'countdown', 'sevenRain'].includes(s.type) || s.hold === true, t + ' ' + s.type);
  }
  for (const p of steps(sc).filter(s => s.type === 'push' || s.type === 'czPush')) {
    assert.equal(p.at, 'after');
    assert.ok(p.decisive ? p.color >= 3 : p.color >= 4);
  }
  if (sc.announce) assert.ok(win);
  if (sc.announce === 'nextLever') assert.ok(sc.next.length > 0); else assert.equal(sc.next.length, 0);
}

test('引き戻しゾーン: 帯と残りG・予告あり・成功は「引き戻し！」の虹・失敗は fail(hiki)', () => {
  const rng = seeded(71);
  let teasers = 0, n = 0;
  for (let i = 0; i < 3000; i++) {
    const heat = Math.floor(rng() * 6), koyaku = KOYAKU[Math.floor(rng() * KOYAKU.length)], kind = i % 3;
    let cue = { heat }, events = [];
    if (kind === 1) { cue = { heat, reveal: 'hiki_win', push: heat }; events = [{ type: 'hiki_win' }]; }
    if (kind === 2) { cue = { heat, reveal: 'hiki_lose', push: heat }; events = [{ type: 'at_end', sets: 2, gain: 300 }]; }
    const ctx = { mode: 'hikimodoshi', heat, koyaku, cue, events, hiki: { left: kind === 2 ? 1 : 4 } };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    const band = sc.lever.find(s => s.type === 'hikiBand');
    assert.ok(band);
    assert.equal(band.left, kind === 2 ? 0 : 3);
    const types = steps(sc).map(s => s.type);
    const pc = cue.push != null ? Math.min(cue.push, heat) : -1;
    assert.equal(sc.after.some(s => s.type === 'push' && s.decisive), pc >= 3, '決着の PUSH ' + pc);
    if (kind === 1) {
      assert.equal(sc.announce, 'stop3');
      assert.ok(sc.after.some(s => s.type === 'rainbow' && s.text === '引き戻し！'), types.join(','));
    } else {
      assert.ok(!types.some(t => S.CONFIRM.includes(t)));
    }
    if (kind === 2) assert.ok(sc.after.some(s => s.type === 'fail' && s.kind === 'hiki'));
    if (kind === 0) { n++; if (types.some(t => !['hikiBand', 'rareSign'].includes(t))) teasers++; }
  }
  assert.ok(teasers / n > 0.4, '予告が少ない ' + teasers + '/' + n);
  assert.deepEqual(S.context({ cue: {} }, { mode: 'hikimodoshi', hiki: { left: 3 } }).hiki, { left: 3 });
});

test('引き戻しゾーン: エンジンで回しても規則を守る（強制 hiki → 継続チャレンジ失敗 → ゾーン → 成功）', () => {
  const model = SPEC.MODELS.B, rng = seeded(72), fx = seeded(73), srng = seeded(74);
  let st = Engine.initialState();
  const saw = { hiki: 0, win: 0 };
  for (let i = 0; i < 6000 && saw.win < 3; i++) {
    const before = Engine.publicState(st);
    const force = before.mode === 'normal' && !st.zencho ? 'at' : (before.mode === 'decide' || before.mode === 'at') ? 'hiki' : null;
    const r = Engine.spin(model, 1, st, rng, force, fx);
    const ctx = S.context(r, before);
    const sc = S.build(ctx, srng);
    check(sc, ctx);
    if (before.mode === 'hikimodoshi') { saw.hiki++; assert.ok(sc.lever.some(s => s.type === 'hikiBand')); }
    if (r.cue.reveal === 'hiki_win') { saw.win++; assert.ok(sc.after.some(s => s.type === 'rainbow')); }
    st = r.pendingStop ? Engine.settleStop(model, 1, r.state, r.navi || null, rng).state : r.state;
  }
  assert.ok(saw.hiki > 0 && saw.win > 0, JSON.stringify(saw));
});

test('再チャレンジ: 失敗の決着で「もう一回！」（retry）→ 継続チャレンジ開始。復活・fail は出さない', () => {
  const rng = seeded(75);
  for (let i = 0; i < 1000; i++) {
    const heat = Math.floor(rng() * 6);
    const ctx = { mode: 'challenge', heat, koyaku: 'miss', cue: { heat, sevens: 1, reveal: 'retry', push: heat, bg: 2 },
      events: [{ type: 'seven', count: 1, got: 5 }, { type: 'challenge_retry' }], challenge: { left: 1, got: 4 } };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    const types = sc.after.map(s => s.type);
    assert.ok(types.indexOf('retry') >= 0 && types.indexOf('retry') < types.indexOf('challengeStart'), types.join(','));
    assert.equal(sc.after.find(s => s.type === 'retry').remain, 2);
    assert.ok(!types.includes('fail') && !types.includes('revive'));
    if (heat >= 3) assert.ok(types.indexOf('push') >= 0 && types.indexOf('push') < types.indexOf('retry'));
  }
  assert.equal(S.winOf({ reveal: 'retry' }, []), true);
  assert.equal(S.winOf({ reveal: 'hiki_win' }, []), true);
  assert.equal(S.winOf({ reveal: 'hiki_lose' }, []), false);
});

test('決定フェーズ: 延長は「延長！ +5G」・上乗せはドラム式（途中で止まる数は本当の G 数より小さく、上がっていく）', () => {
  const rng = seeded(76);
  let climbs = 0;
  for (let i = 0; i < 2000; i++) {
    const g = [10, 20, 30, 50, 100, 300][i % 6], heat = Math.floor(rng() * 6);
    const ctx = { mode: 'decide', heat, koyaku: 'bell', cue: { heat, reveal: 'extend' },
      events: [{ type: 'uwanose', games: g, phase: 'decide' }, { type: 'decide_extend', games: 5 }] };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    const ex = sc.after.find(s => s.type === 'extend');
    assert.ok(ex && ex.games === 5);
    const uw = steps(sc).find(s => s.type === 'uwanose');
    assert.equal(uw.drum, true);
    for (let k = 0; k < uw.climb.length; k++) {
      assert.ok(uw.climb[k] < g);
      if (k) assert.ok(uw.climb[k] > uw.climb[k - 1]);
    }
    if (uw.climb.length) climbs++;
    if (g === 10) assert.equal(uw.climb.length, 0);
  }
  assert.ok(climbs > 300 && climbs < 1000, String(climbs));
  const none = S.build({ mode: 'decide', heat: 0, cue: { heat: 0 }, events: [{ type: 'decide_end', games: 50 }] }, rng);
  assert.ok(!none.after.some(s => s.type === 'extend'));
});

test('乱入: +50G 以上の上乗せ・極への昇格のとき（決定フェーズ・AT 本編）だけ、約60%', () => {
  const rng = seeded(77);
  let hit = 0, n = 0;
  for (let i = 0; i < 3000; i++) {
    const g = [10, 30, 50, 100][i % 4];
    const mode = i % 2 ? 'decide' : 'at';
    const sc = S.build({ mode, heat: 3, koyaku: 'cherry', cue: { heat: 3 }, events: [{ type: 'uwanose', games: g, phase: mode }] }, rng);
    const has = sc.after.some(s => s.type === 'intrude');
    if (g < 50) assert.ok(!has);
    else { n++; if (has) hit++; }
  }
  assert.ok(hit / n > 0.5 && hit / n < 0.7, hit + '/' + n);
  const kw = S.build({ mode: 'at', heat: 4, koyaku: 'chance', cue: { heat: 4 }, events: [{ type: 'kiwami_up', reason: 'chance' }] }, () => 0.1);
  assert.ok(kw.after.some(s => s.type === 'intrude'));
  const ch = S.build({ mode: 'challenge', heat: 5, koyaku: 'miss', cue: { heat: 5, sevens: 1, reveal: 'continue', push: 5 },
    events: [{ type: 'seven', count: 1, got: 7 }, { type: 'kiwami_up', reason: 'reversal' }, { type: 'continue', reversal: false, kiwami: true }],
    challenge: { left: 2, got: 6 } }, () => 0.1);
  assert.ok(!ch.after.some(s => s.type === 'intrude'), '継続チャレンジは 7 の演出だけ');
});

test('ボタン色変化・図柄変化: 熱いゲームだけ・色は熱さ以下（虹はこのゲームの当選だけ）・AT と継続チャレンジには出さない', () => {
  const rng = seeded(78);
  const cnt = { tint: [0, 0, 0, 0, 0, 0], sym: [0, 0, 0, 0, 0, 0], n: [0, 0, 0, 0, 0, 0] };
  for (let i = 0; i < 12000; i++) {
    const heat = i % 6, win = heat === 5 && rng() < 0.5;
    const cue = win ? { heat, reveal: 'at' } : { heat };
    const events = win ? [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] : [];
    const ctx = { mode: 'normal', heat, koyaku: 'miss', cue, events };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    cnt.n[heat]++;
    const t = sc.lever.find(s => s.type === 'btnTint');
    if (t) { cnt.tint[heat]++; assert.ok(t.color <= heat); if (t.color === 5) assert.ok(win); }
    const g = steps(sc).find(s => s.type === 'symGold');
    if (g) { cnt.sym[heat]++; assert.ok(heat >= 3 && g.color <= Math.min(heat, 4)); assert.ok(g.at.startsWith('stop')); }
  }
  assert.equal(cnt.tint[0] + cnt.tint[1], 0);
  assert.ok(cnt.tint[3] / cnt.n[3] > 0.2 && cnt.tint[3] / cnt.n[3] < 0.4);
  assert.equal(cnt.sym[0] + cnt.sym[1] + cnt.sym[2], 0);
  assert.ok(cnt.sym[4] / cnt.n[4] > 0.15 && cnt.sym[4] / cnt.n[4] < 0.35);
  for (const mode of ['at', 'challenge', 'decide']) for (let i = 0; i < 300; i++) {
    const sc = S.build({ mode, heat: 4, koyaku: 'bell', cue: { heat: 4 }, events: [] }, rng);
    assert.ok(!steps(sc).some(s => s.type === 'btnTint' || s.type === 'symGold'), mode);
  }
});

test('ボーナスタイム: 継続のゲームは虹の後に bonusStart、ボーナス中は PUSH・予告なしで 7 → +NG、最後に bonusEnd', () => {
  const rng = seeded(80);
  for (let i = 0; i < 1500; i++) {
    const heat = 1 + Math.floor(rng() * 5);
    // 継続のゲーム（6 → 9 個: 2 個がボーナス）
    const c1 = { mode: 'challenge', heat, koyaku: 'miss', cue: { heat, sevens: 3, reveal: 'continue', push: heat },
      events: [{ type: 'seven', count: 3, got: 9 }, { type: 'continue', reversal: false, kiwami: false }, { type: 'seven_bonus', count: 2, games: 20 }],
      challenge: { left: 6, got: 6 } };
    const s1 = S.build(c1, rng);
    check(s1, c1);
    const t1 = s1.after.map(s => s.type);
    assert.ok(t1.indexOf('rainbow') >= 0 && t1.indexOf('rainbow') < t1.indexOf('bonusStart'), t1.join(','));
    assert.equal(s1.after.find(s => s.type === 'bonusStart').games, 20);
    assert.equal(s1.after.find(s => s.type === 'sevenFly').count, 1);
    // ボーナス中
    const c2 = { mode: 'challenge', heat, koyaku: KOYAKU[i % 6], navi: [0, 1, 2], cue: { heat, sevens: i % 3 },
      events: [{ type: 'seven', count: i % 3, got: 9 + (i % 3) }].concat(i % 3 ? [{ type: 'seven_bonus', count: i % 3, games: (i % 3) * 10 }] : []),
      challenge: { left: i % 2 ? 1 : 4, got: 9, bonus: true } };
    if (i % 2) c2.events.push({ type: 'challenge_bonus_end', extra: 2 + (i % 3), games: (2 + (i % 3)) * 10 });
    const s2 = S.build(c2, rng);
    check(s2, c2);
    const t2 = steps(s2).map(s => s.type);
    for (const t of t2) assert.ok(['navi', 'counter', 'sevenTenpai', 'bonusSeven', 'bonusEnd'].includes(t), 'ボーナス中に ' + t);
    assert.equal(t2.includes('bonusSeven'), i % 3 > 0);
    assert.equal(t2.includes('bonusEnd'), i % 2 === 1);
  }
  // 逆転継続（最後のゲーム）: すぐ bonusEnd
  const rv = S.build({ mode: 'challenge', heat: 5, koyaku: 'miss', cue: { heat: 5, sevens: 3, sevenLine: true, reveal: 'continue', push: 5 },
    events: [{ type: 'seven', count: 3, got: 7 }, { type: 'continue', reversal: true, kiwami: false }], challenge: { left: 1, got: 4 } }, rng);
  assert.ok(!rv.after.some(s => s.type === 'bonusStart'));
});

test('リーチ目:当選を告知するゲームの約10%（外れでは出さない）・プレミア: AT 当選の約2%（強制もできる）は告知の虹の直後', () => {
  const rng = seeded(79);
  let reach = 0, prem = 0, wins = 0;
  for (let i = 0; i < 20000; i++) {
    const win = i % 2 === 0, heat = win ? 3 + (i % 3) : i % 5;
    const cue = win ? { heat, reveal: 'at' } : { heat };
    const events = win ? [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] : [];
    const ctx = { mode: 'normal', heat, koyaku: 'miss', cue, events };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    if (sc.reach) assert.ok(sc.stop3.some(s => s.type === 'reachMe'));
    if (!win) { assert.ok(!sc.reach && !sc.premium); continue; }
    wins++;
    if (sc.reach) reach++;
    if (sc.premium) {
      prem++;
      const list = sc.next.some(s => s.type === 'premium') ? sc.next : sc.after;
      const k = list.findIndex(s => s.type === 'premium');
      assert.equal(list[k - 1].type, 'rainbow');
    }
  }
  assert.ok(reach / wins > 0.06 && reach / wins < 0.14, reach + '/' + wins);
  assert.ok(prem / wins > 0.01 && prem / wins < 0.035, prem + '/' + wins);
  const forced = S.build({ mode: 'normal', heat: 5, cue: { heat: 5, reveal: 'at' }, events: [{ type: 'at_start' }], premium: true }, rng);
  assert.ok(forced.premium && steps(forced).some(s => s.type === 'premium'));
  const noAt = S.build({ mode: 'normal', heat: 2, cue: { heat: 2 }, events: [], premium: true }, rng);
  assert.ok(!noAt.premium);
});

test('違和感・矛盾: 正直さ（無音3つは当たりだけ・矛盾ルーレットは上振れのみ赤以上・見えない7は7があるときだけ・「確定」の書き換えは当たりだけ）', () => {
  const rng = seeded(82);
  const seen = {};
  const bump = k => { seen[k] = (seen[k] || 0) + 1; };
  for (let i = 0; i < 30000; i++) {
    const heat = Math.floor(i / 3) % 6, win = heat >= 3 && rng() < 0.4;
    const kind = i % 3;
    let ctx;
    if (kind === 0) {
      const cue = win ? { heat, reveal: 'at' } : { heat, reveal: rng() < 0.3 ? 'fake' : null };
      ctx = { mode: 'normal', stage: i % 2 ? 'night' : 'evening', heat, koyaku: 'miss', cue, events: win ? [{ type: 'at_start', kiwami: false, freeze: false, ceiling: false }] : [] };
    } else if (kind === 1) {
      const count = Math.floor(rng() * 4), got = 2 + Math.floor(rng() * 4);
      ctx = { mode: 'challenge', heat, koyaku: KOYAKU[i % 6], cue: { heat, sevens: count }, events: [{ type: 'seven', count, got: got + count }], challenge: { left: 5, got } };
    } else {
      ctx = { mode: i % 2 ? 'at' : 'decide', heat, koyaku: 'bell', navi: null, cue: { heat, naviHidden: rng() < 0.5 }, events: [] };
    }
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    const w = S.winOf(ctx.cue, ctx.events);
    if (sc.silent.length) { bump('silent' + sc.silent.length); if (sc.silent.length === 3) assert.ok(w); else assert.ok(heat >= 3); }
    for (const st of steps(sc)) {
      if (st.type === 'sevenRoulette' && st.under != null) { bump('under'); assert.ok(heat >= 3 && st.under < ctx.cue.sevens); }
      if (st.type === 'telopGlitch') { bump('glitch'); if (st.flash === '確定') assert.ok(w && sc.announce === 'nextLever'); else assert.ok(!w); }
      if (st.type === 'cutin' && st.swap) { bump('swap'); assert.ok(st.color >= 3); }
      if (st.type === 'stepup' && st.reverse) { bump('reverse'); if (st.reverse === 'stay') assert.ok(!w); }
      if (st.type === 'lampDark') { bump('dark'); assert.ok(heat >= 3); }
      if (st.type === 'lampOnly') { bump('lampOnly'); assert.ok(heat >= 4); }
      if (st.type === 'meterOverflow') { bump('overflow'); assert.ok(ctx.challenge.got >= 5 && ctx.challenge.got < 7); }
      if (st.type === 'naviHidden') { bump('naviHidden'); assert.ok(ctx.cue.naviHidden && !ctx.navi); }
    }
    if (sc.hiddenSeven) { bump('hidden7'); assert.ok(ctx.cue.sevens >= 1 && ctx.koyaku !== 'chance'); assert.ok(sc.after.find(s => s.type === 'sevenFly').hidden === 1); }
  }
  for (const k of ['silent1', 'silent3', 'under', 'glitch', 'swap', 'reverse', 'dark', 'lampOnly', 'overflow', 'naviHidden', 'hidden7']) assert.ok(seen[k] > 0, k + ' ' + JSON.stringify(seen));
});

test('上乗せの 7揃い:決定フェーズ・AT の上乗せ＋ハズレのゲームだけ、G 数ごとに 20/30/40/60%。玉・ドラム・+NG の帯の代わり', () => {
  const rng = seeded(81);
  const rate = { 10: [0, 0], 20: [0, 0], 30: [0, 0], 50: [0, 0], 100: [0, 0] };
  for (let i = 0; i < 20000; i++) {
    const g = [10, 20, 30, 50, 100][i % 5], mode = i % 2 ? 'decide' : 'at', heat = i % 6;
    const ctx = { mode, heat, koyaku: 'miss', cue: { heat }, events: [{ type: 'uwanose', games: g, phase: mode }] };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    rate[g][0]++;
    if (sc.sevenLine) {
      rate[g][1]++;
      const st = sc.stop3.find(s => s.type === 'sevenLineUwanose');
      assert.ok(st && st.amount === g && st.announce);
      const types = steps(sc).map(s => s.type);
      assert.ok(!types.includes('orb') && !types.includes('uwanose'), types.join(','));
      if (mode === 'decide') assert.equal(sc.after.filter(s => s.type === 'counter').reduce((a, s) => a + s.add, 0), g);
    } else assert.ok(!sc.stop3.some(s => s.type === 'sevenLineUwanose'));
  }
  const r = k => rate[k][1] / rate[k][0];
  assert.ok(Math.abs(r(10) - 0.2) < 0.03 && Math.abs(r(20) - 0.3) < 0.03 && Math.abs(r(30) - 0.4) < 0.03 && Math.abs(r(50) - 0.6) < 0.03 && Math.abs(r(100) - 0.6) < 0.03, JSON.stringify(rate));
  // ハズレ以外・上乗せなし・通常時/チャレンジには出ない
  for (let i = 0; i < 3000; i++) {
    const k = ['replay', 'bell', 'cherry', 'watermelon', 'chance'][i % 5];
    assert.ok(!S.build({ mode: i % 2 ? 'decide' : 'at', heat: 3, koyaku: k, cue: { heat: 3 }, events: [{ type: 'uwanose', games: 100, phase: 'at' }] }, rng).sevenLine);
    assert.ok(!S.build({ mode: 'decide', heat: 3, koyaku: 'miss', cue: { heat: 3 }, events: [] }, rng).sevenLine);
    assert.ok(!S.build({ mode: ['normal', 'cz', 'challenge', 'hikimodoshi'][i % 4], heat: 3, koyaku: 'miss', cue: { heat: 3 }, events: [{ type: 'uwanose', games: 100, phase: 'at' }] }, rng).sevenLine);
  }
});

test('決定フェーズの小さな上乗せ: 毎ゲーム smallUp と counter（止めない）。玉の「…」は出さない。玉・ドラム・7揃いは大きい上乗せだけ', () => {
  const rng = seeded(83);
  for (let i = 0; i < 3000; i++) {
    const heat = i % 6, sm = 1 + (i % 5), big = [0, 0, 10, 30, 100][i % 5];
    const events = [{ type: 'uwanose', games: sm, phase: 'decide', small: true }].concat(big ? [{ type: 'uwanose', games: big, phase: 'decide' }] : []);
    const ctx = { mode: 'decide', heat, koyaku: i % 2 ? 'miss' : 'bell', cue: { heat }, events };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    const su = sc.stop3.filter(s => s.type === 'smallUp');
    assert.equal(su.length, 1); assert.equal(su[0].amount, sm); assert.equal(su[0].block, false);
    assert.equal(sc.after.filter(s => s.type === 'counter').reduce((a, s) => a + s.add, 0), sm + big);
    for (const st of steps(sc)) {
      if (st.type === 'orb' && st.phase === 'break' && st.empty) assert.ok(st.quiet || st.text !== '…', '「…」が出た');
      if (st.type === 'uwanose') assert.equal(st.amount, big);
      if (st.type === 'sevenLineUwanose') assert.equal(st.amount, big);
    }
    if (!big) assert.ok(!steps(sc).some(s => s.type === 'uwanose' || s.type === 'sevenLineUwanose'));
  }
});

test('サプライズナビ: 通常時・前兆で cue.surpriseNavi とナビがあるゲームだけ（止めない）', () => {
  const rng = seeded(84);
  for (let i = 0; i < 2000; i++) {
    const heat = i % 6, on = i % 2 === 0, navi = i % 3 ? [1, 0, 2] : null;
    const ctx = { mode: 'normal', stage: i % 4 ? 'day' : 'zencho', heat, koyaku: 'bell', navi, cue: { heat, surpriseNavi: on }, events: [] };
    const sc = S.build(ctx, rng);
    check(sc, ctx);
    const st = sc.lever.filter(s => s.type === 'surpriseNavi');
    assert.equal(st.length, on && navi ? 1 : 0);
    if (st.length) { assert.equal(st[0].block, false); assert.deepEqual(st[0].order, navi); }
  }
  const at = S.build({ mode: 'at', heat: 2, koyaku: 'bell', navi: [0, 1, 2], cue: { heat: 2, surpriseNavi: true }, events: [] }, rng);
  assert.ok(!at.lever.some(s => s.type === 'surpriseNavi'));
});

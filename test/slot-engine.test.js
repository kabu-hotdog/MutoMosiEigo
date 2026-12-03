const test = require('node:test');
const assert = require('node:assert/strict');
const SPEC = require('../js/slot-spec');
const E = require('../js/slot-engine');
const A = SPEC.MODELS.A;
const hi = () => 0.999;

function run(state, n, force, rng = Math.random) {
  let st = state; const evs = []; const cues = [];
  for (let i = 0; i < n; i++) {
    const r = E.lever(A, 3, st, rng, i === 0 ? force : undefined);
    st = r.result.state; evs.push(...(r.settled ? r.settled.events : []), ...r.result.events); cues.push(r.result.cue);
    if (r.result.pendingStop) { const s = E.settleStop(A, 3, st, r.result.navi || [0, 1, 2], rng); st = s.state; evs.push(...s.events); }
  }
  return { st, evs, cues };
}

test('initialState は normal・pending なし', () => {
  const s = E.initialState();
  assert.equal(s.mode, 'normal'); assert.equal(s.pending, null); assert.equal(s.kiwami, false);
});

test('押し順ベル: 正解8枚・外れ1枚・order null は外れ', () => {
  const r = E.spin(A, 1, E.initialState(), hi, 'bell');
  assert.equal(r.koyaku, 'bell'); assert.equal(r.pendingStop, true); assert.equal(r.payout, 0);
  assert.equal(r.navi, null, '通常時はナビなし');
  const ord = r.state.pending.order;
  assert.equal(E.settleStop(A, 1, r.state, ord).payout, 8);
  const wrong = [ord[1], ord[0], ord[2]];
  assert.equal(E.settleStop(A, 1, r.state, wrong).payout, 1);
  assert.equal(E.settleStop(A, 1, r.state, null).payout, 1);
  assert.throws(() => E.settleStop(A, 1, E.initialState(), [0, 1, 2]));
});

test('lever は未精算のベルを1枚で精算してから回す', () => {
  const r1 = E.spin(A, 1, E.initialState(), hi, 'bell');
  const r2 = E.lever(A, 1, r1.state, hi);
  assert.equal(r2.settled.payout, 1);
  assert.equal(r2.result.state.pending, null);
});

test('force=zencho_at: 前兆 → 決着で AT 開始 → 決定フェーズ', () => {
  const { st, evs, cues } = run(E.initialState(), 40, 'zencho_at');
  assert.ok(evs.some(e => e.type === 'at_start'));
  assert.ok(cues.some(c => c.reveal === 'at'));
  assert.ok(['decide', 'at', 'challenge', 'hikimodoshi', 'normal'].includes(st.mode));
});

test('force=zencho_fake: 前兆の決着は fake で normal に戻る', () => {
  const { evs, cues } = run(E.initialState(), 40, 'zencho_fake', hi);
  assert.ok(cues.some(c => c.reveal === 'fake'));
  assert.ok(!evs.some(e => e.type === 'at_start'));
});

test('force=cz: 前兆 → CZ 開始', () => {
  const { evs } = run(E.initialState(), 40, 'cz', hi);
  assert.ok(evs.some(e => e.type === 'cz_start'));
});

test('天井で前兆なしに AT 開始', () => {
  const st = Object.assign(E.initialState(), { sinceHit: A.ceiling - 1 });
  const r = E.spin(A, 1, st, hi);
  assert.ok(r.events.some(e => e.type === 'at_start' && e.ceiling));
  assert.equal(r.state.mode, 'decide');
});

test('決定フェーズ10G → AT本編（G数 = 合計）', () => {
  const st = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 1, total: 55 }, atSets: 1 });
  const r = E.spin(A, 1, st, hi, 'miss');
  const add = r.events.filter(e => e.type === 'uwanose').reduce((a, e) => a + e.games, 0);  // 毎ゲームの小さい上乗せ
  assert.ok(add >= 1);
  assert.equal(r.state.mode, 'at'); assert.equal(r.state.atLeft, 55 + add);
  assert.ok(r.events.some(e => e.type === 'decide_end' && e.games === 55 + add));
});

test('AT 中の押し順ベルはナビが出る', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1 });
  const r = E.spin(A, 1, st, hi, 'bell', () => 0.5);   // ナビ消失（fxRng・まれ）は起こさない
  assert.deepEqual(r.navi, r.state.pending.order);
});

test('AT 本編が尽きたら継続チャレンジ。force=reversal は逆転継続', () => {
  let st = Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 });
  let r = E.spin(A, 1, st, hi, 'reversal');
  assert.equal(r.state.mode, 'challenge');
  st = r.state; let last;
  while (st.mode === 'challenge') { last = E.spin(A, 1, st, hi, 'miss'); st = last.state; }
  assert.equal(last.cue.sevenLine, true);
  assert.equal(last.cue.reveal, 'continue');
  assert.equal(st.mode, 'decide');
  assert.equal(st.atSets, 2);
});

test('継続チャレンジ: 残り1Gの時点で got>=4', () => {
  for (let i = 0; i < 300; i++) {
    let st = Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 });
    st = E.spin(A, 1, st, Math.random, 'miss').state;
    while (st.mode === 'challenge') {
      if (st.challenge.left === 1) assert.ok(st.challenge.got >= 4);
      st = E.spin(A, 1, st, Math.random, 'miss').state;
      if (st.pending) st = E.settleStop(A, 1, st, null).state;
    }
  }
});

test('エンディング: 差枚が endingGain に届いたら演出だけ（AT は続き、一連の AT で 1 回だけ）', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 50, atSets: 2, atGain: A.endingGain - 2 });
  const r = E.spin(A, 1, st, hi, 'watermelon'); // +6-3 = +3 → 到達
  assert.ok(r.events.some(e => e.type === 'ending'));
  assert.ok(!r.events.some(e => e.type === 'at_end'));
  assert.equal(r.state.mode, 'at'); assert.equal(r.state.endingShown, true);
  const r2 = E.spin(A, 1, r.state, hi, 'watermelon');
  assert.ok(!r2.events.some(e => e.type === 'ending'));   // 2 回目は出ない
  // AT が終わったら at_end.ending = true、次の AT ではまた出せる
  let s3 = Object.assign(E.fromData(JSON.parse(JSON.stringify(r2.state))), { atLeft: 0 });
  assert.equal(s3.endingShown, true);
  const fresh = Object.assign(E.initialState(), { mode: 'at', atLeft: 50, atSets: 1, atGain: A.endingGain - 2 });
  assert.ok(E.spin(A, 1, fresh, hi, 'watermelon').events.some(e => e.type === 'ending'));
});

test('AT 終了の event に設定示唆が付く', () => {
  // 継続チャレンジ失敗の後は引き戻しゾーン。その最後のゲーム（失敗）で AT 終了
  const st = Object.assign(E.initialState(), { mode: 'hikimodoshi', atSets: 1,
    hiki: { left: 1, total: 10, win: false, winLeft: -1 } });
  const r = E.spin(A, 1, st, hi, 'miss');
  const end = r.events.find(e => e.type === 'at_end');
  assert.ok(end);
  assert.ok(['default', 'odd', 'even', 'ge2', 'gold', 'rainbow'].includes(end.endScreen));
  assert.equal(end.trophy, null); // 設定1
});

test('publicState は秘密を消す', () => {
  const st = Object.assign(E.initialState(), { mode: 'zencho',
    zencho: { left: 5, total: 10, dest: 'at', stageAt: 4, battle: true, freeze: true },
    pending: { order: [2, 0, 1], navi: false } });
  const p = E.publicState(st);
  assert.equal(p.mode, 'normal', '前兆中は normal に見せる'); assert.equal(p.zencho, null);
  assert.equal(p.pending.order, undefined);
  for (const k of ['stageAt', 'total', 'dest', 'freeze', 'script', 'win', 'reversal', 'forceReversal', 'battle']) {
    assert.ok(!JSON.stringify(p).includes('"' + k + '"'), k);
  }
  const st2 = Object.assign(E.initialState(), { mode: 'challenge',
    challenge: { left: 3, script: [1, 2, 3], got: 4, win: true, reversal: false } });
  assert.deepEqual(E.publicState(st2).challenge, { left: 3, got: 4 });
  const j2 = JSON.stringify(E.publicState(Object.assign(st2, { forceReversal: true })));
  for (const k of ['script', 'win', 'reversal', 'forceReversal', 'dest', 'freeze', 'stageAt']) assert.ok(!j2.includes('"' + k + '"'), k);
});

test('spin は渡した state を書き換えない', () => {
  const st = E.initialState(); const copy = JSON.parse(JSON.stringify(st));
  E.spin(A, 1, st, Math.random, 'zencho_at');
  assert.deepEqual(st, copy);
});

test('fromData は壊れた値でも initialState を返す', () => {
  assert.deepEqual(E.fromData(null), E.initialState());
  assert.deepEqual(E.fromData({ mode: 'bogus' }).mode, 'normal');
  assert.equal(E.fromData({ mode: 'at', atLeft: 5 }).atLeft, 5);
});

test('長時間回しても例外なく、mode は既知の値', () => {
  const { st } = run(E.initialState(), 20000, undefined);
  assert.ok(['normal', 'zencho', 'cz', 'decide', 'at', 'challenge', 'hikimodoshi'].includes(st.mode));
});

test('force=reversal は決定フェーズ中でも継続チャレンジまで持ち越す', () => {
  let st = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 10, total: 20 }, atSets: 1 });
  st = E.spin(A, 1, st, hi, 'reversal').state;
  assert.equal(st.forceReversal, true);
  let last, guard = 0;
  while (st.mode !== 'challenge' && guard++ < 500) st = E.spin(A, 1, st, hi, 'miss').state;
  assert.equal(st.mode, 'challenge'); assert.equal(st.challenge.reversal, true); assert.ok(!st.forceReversal);
  while (st.mode === 'challenge') { last = E.spin(A, 1, st, hi, 'miss'); st = last.state; }
  assert.equal(last.cue.sevenLine, true); assert.equal(last.cue.reveal, 'continue');
  assert.equal(E.fromData(Object.assign(E.initialState(), { mode: 'at', atLeft: 3, forceReversal: true })).forceReversal, true);
});

test('AT の境界: AT 開始ゲームのベルは差枚に入れない・AT 中のベルは入れる', () => {
  const lo = () => 0.001;
  const st = Object.assign(E.initialState(), { mode: 'cz', cz: { left: 5 } });
  const r = E.spin(A, 1, st, lo, 'bell');
  assert.equal(r.state.mode, 'decide');
  const s = E.settleStop(A, 1, r.state, r.state.pending.order);
  assert.equal(s.payout, 8); assert.equal(s.state.atGain, 0);
  const st2 = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1, atGain: 100 });
  const r2 = E.spin(A, 1, st2, hi, 'bell');
  assert.equal(E.settleStop(A, 1, r2.state, r2.state.pending.order).state.atGain, 105);
});

test('AT 開始で stage は day', () => {
  const st = Object.assign(E.initialState(), { sinceHit: A.ceiling - 1, stage: 'night' });
  assert.equal(E.spin(A, 1, st, hi).state.stage, 'day');
});

test('エンディング: settleStop のベルで到達しても演出だけ（AT は続く）', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 50, atSets: 2, atGain: A.endingGain - 4 });
  const r = E.spin(A, 1, st, hi, 'bell');
  assert.equal(r.state.mode, 'at');
  const s = E.settleStop(A, 1, r.state, r.state.pending.order, hi);
  assert.ok(s.events.some(e => e.type === 'ending'));
  assert.ok(!s.events.some(e => e.type === 'at_end'));
  assert.equal(s.state.mode, 'at'); assert.equal(s.state.pending, null); assert.equal(s.state.endingShown, true);
});

test('エンディングを見せた AT が終わると at_end.ending = true', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 2, atGain: A.endingGain + 10, endingShown: true });
  let cur = st, end = null, seed = 4242;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };   // 固定の乱数（引き戻し当選で別の AT になって揺れないように）
  for (let i = 0; i < 400 && !end; i++) {
    const r = E.spin(A, 1, cur, rng, 'miss');
    cur = r.state; end = r.events.find(e => e.type === 'at_end') || null;
    if (cur.pending) { const s = E.settleStop(A, 1, cur, null); cur = s.state; end = end || s.events.find(e => e.type === 'at_end') || null; }
  }
  assert.ok(end, 'AT が終わる'); assert.equal(end.ending, true);
});

test('AT が終わったゲームのベルは pending が残り、あとで精算できる', () => {
  const st = Object.assign(E.initialState(), { mode: 'hikimodoshi', atSets: 1,
    hiki: { left: 1, total: 10, win: false, winLeft: -1 } });
  const r = E.spin(A, 1, st, hi, 'bell');
  assert.ok(r.events.some(e => e.type === 'at_end'));
  assert.equal(r.state.mode, 'normal'); assert.ok(r.state.pending);
  const s = E.settleStop(A, 1, r.state, r.state.pending.order);
  assert.equal(s.payout, 8); assert.equal(s.state.pending, null); assert.equal(s.state.atGain, 0);
});

test('settleStop は文字列の押し順も数値として比べる', () => {
  const r = E.spin(A, 1, E.initialState(), hi, 'bell');
  assert.equal(E.settleStop(A, 1, r.state, r.state.pending.order.map(String)).payout, 8);
});

test('継続チャレンジ中、7が2個未満のゲームではチャンス目を出さない（7-7-BARの7と数がずれるため）', () => {
  const st = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1,
    challenge: { left: 3, script: [0, 1, 3], got: 0, win: false, reversal: false } });
  const r = E.spin(A, 1, st, () => 0.999, 'chance');
  assert.equal(r.koyaku, 'miss');
  assert.equal(r.cue.sevens, 0);
  const st2 = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1,
    challenge: { left: 1, script: [3], got: 4, win: true, reversal: false } });
  assert.equal(E.spin(A, 1, st2, () => 0.999, 'chance').koyaku, 'chance');
});

test('AT 中（decide/at/challenge）は押し順ベルが atBell の確率で出る。通常時は bell のまま', () => {
  for (const key of ['A', 'B']) {
    const M = SPEC.MODELS[key];
    assert.ok(M.atBell > M.bell, key + ': atBell > bell');
    const v = M.replay + (M.bell + M.atBell) / 2;   // bell と atBell の境目の間
    const rng = () => v;
    assert.notEqual(E.spin(M, 1, E.initialState(), rng).koyaku, 'bell', key + ' normal');
    const at = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1 });
    assert.equal(E.spin(M, 1, at, rng).koyaku, 'bell', key + ' at');
    const dc = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 5, total: 20 }, atSets: 1 });
    assert.equal(E.spin(M, 1, dc, rng).koyaku, 'bell', key + ' decide');
    const ch = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1,
      challenge: { left: 5, script: [0, 0, 0, 0, 0, 1, 2, 2, 2], got: 0, win: true, reversal: false } });
    assert.equal(E.spin(M, 1, ch, rng).koyaku, 'bell', key + ' challenge');
    const cz = Object.assign(E.initialState(), { mode: 'cz', cz: { left: 5 } });
    assert.notEqual(E.spin(M, 1, cz, rng).koyaku, 'bell', key + ' cz');
  }
});

test('極の AT 中は押し順ベルが atBellKiwami の確率で出る（通常の AT より多い）', () => {
  for (const key of ['A', 'B']) {
    const M = SPEC.MODELS[key];
    assert.ok(M.atBellKiwami > M.atBell, key + ': atBellKiwami > atBell');
    const v = M.replay + (M.atBell + M.atBellKiwami) / 2;   // atBell と atBellKiwami の境目の間
    const rng = () => v;
    const at = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1 });
    assert.notEqual(E.spin(M, 1, at, rng).koyaku, 'bell', key + ' at（極でない）');
    assert.equal(E.spin(M, 1, Object.assign({}, at, { kiwami: true }), rng).koyaku, 'bell', key + ' at（極）');
    const dc = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 5, total: 20 }, atSets: 1, kiwami: true });
    assert.equal(E.spin(M, 1, dc, rng).koyaku, 'bell', key + ' decide（極）');
  }
});

// ---- 熱さ（期待度）の抽選 ----
const B = SPEC.MODELS.B;
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
// 場面ごとに [heat, truth] を集める（truth はテスト側で state と events から独立に求める）
function heatSamples(scene, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let st, truth, r;
    if (scene === 'normal') {
      st = E.initialState();
      r = E.spin(A, 6, st, Math.random, i % 2 ? 'zencho_at' : undefined);
      truth = (r.state.mode === 'zencho' && r.state.zencho.dest !== 'fake') || r.events.some(e => e.type === 'at_start');
    } else if (scene === 'zencho') {
      const dest = ['at', 'cz', 'fake'][i % 3];
      st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
        zencho: { left: 1 + (i % 10), total: 20, dest, stageAt: 5, battle: i % 2 === 0, freeze: false } });
      r = E.spin(A, 6, st, Math.random);
      truth = dest !== 'fake' || r.cue.reveal === 'at';
    } else if (scene === 'cz') {
      st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
        zencho: { left: 1, total: 10, dest: 'cz', stageAt: 5, battle: false, freeze: false } });
      st = E.spin(A, 6, st, Math.random, 'miss').state;
      const k = Math.floor(Math.random() * A.czGames);
      for (let j = 0; j < k && st.mode === 'cz'; j++) st = E.spin(A, 6, st, Math.random).state;
      if (st.mode !== 'cz') { i--; continue; }
      truth = st.cz.win;
      r = E.spin(A, 6, st, Math.random);
    } else if (scene === 'at') {
      st = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1, kiwami: i % 4 === 0 });
      r = E.spin(A, 6, st, Math.random);
      truth = r.events.some(e => (e.type === 'uwanose' && e.phase === 'at') || e.type === 'kiwami_up') || !!(r.state.promo && r.state.promo.win);
    } else if (scene === 'challenge') {
      const win = i % 2 === 0;
      st = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1,
        challenge: { left: 3, script: [1, 1, 1], got: 2, win, reversal: false } });
      r = E.spin(A, 6, st, Math.random, 'miss');
      truth = win;
    }
    out.push([r.cue.heat, truth, r]);
  }
  return out;
}

for (const scene of ['normal', 'zencho', 'cz', 'at', 'challenge']) {
  test(`熱さ(${scene}): 0〜5 の整数・虹は真実が当たりのときだけ・当たりの方が平均が高い`, () => {
    const s = heatSamples(scene, scene === 'at' ? 40000 : 12000);
    const hit = [], miss = [];
    for (const [h, t] of s) {
      assert.ok(Number.isInteger(h) && h >= 0 && h <= 5, 'heat ' + h);
      if (!t) assert.notEqual(h, 5, '外れで虹');
      (t ? hit : miss).push(h);
    }
    assert.ok(hit.length > 50 && miss.length > 50, `標本 hit ${hit.length} miss ${miss.length}`);
    assert.ok(mean(hit) > mean(miss) + 0.5, `平均 hit ${mean(hit)} miss ${mean(miss)}`);
  });
}

test('熱さ(decide): 虹は上乗せありのときだけ・上乗せ +10 以上の方が +0 より平均が高い', () => {
  const big = [], zero = [];
  for (let i = 0; i < 40000; i++) {
    const st = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 5, total: 20 }, atSets: 1, kiwami: i % 2 === 0 });
    const r = E.spin(A, 6, st, Math.random);
    const u = r.events.find(e => e.type === 'uwanose' && !e.small);   // 熱さは大きい上乗せで決まる
    const g = u ? u.games : 0;
    assert.ok(Number.isInteger(r.cue.heat) && r.cue.heat >= 0 && r.cue.heat <= 5);
    if (!g) { assert.notEqual(r.cue.heat, 5); zero.push(r.cue.heat); }
    if (g >= 10) big.push(r.cue.heat);
  }
  // 上乗せ表は小さい（下位 AT は控えめ）ので +10 以上で比べる
  assert.ok(big.length > 300, 'big ' + big.length);
  assert.ok(mean(big) > mean(zero) + 0.5, `+10以上 ${mean(big)} +0 ${mean(zero)}`);
});

test('前兆バトルの enemy: 1ゲーム目に決めて毎バトル同じ・勝ちは弱い敵が多い', () => {
  const cnt = { win: [0, 0, 0, 0], lose: [0, 0, 0, 0] };
  for (let i = 0; i < 6000; i++) {
    const dest = i % 2 ? 'at' : 'fake';
    let st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
      zencho: { left: 6, total: 20, dest, stageAt: 5, battle: true, freeze: false } });
    const seen = [];
    let last;
    for (let g = 0; g < 6; g++) {
      last = E.spin(A, 6, st, Math.random, 'miss');
      st = last.state;
      if (last.cue.battle) seen.push(last.cue.enemy);
      else assert.equal(last.cue.enemy, undefined);
    }
    assert.ok(seen.length >= 3 && seen.length <= 6, 'バトルは 3〜6G: ' + seen.length);
    assert.ok([1, 2, 3].includes(seen[0]));
    assert.ok(seen.every(v => v === seen[0]), '毎バトル同じ');
    assert.equal(last.cue.push, last.cue.heat, '決着ゲームの push = heat');
    cnt[dest === 'at' ? 'win' : 'lose'][seen[0]]++;
  }
  assert.ok(cnt.win[1] > cnt.win[3] * 2, '勝ちは弱が多い ' + cnt.win);
  assert.ok(cnt.lose[3] > cnt.lose[1] * 2, '負けは強が多い ' + cnt.lose);
});

test('継続チャレンジ: 開始ゲームに bg（1〜5）、最終ゲームに push。虹の bg は継続のときだけ', () => {
  for (let i = 0; i < 3000; i++) {
    let st = Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 });
    const r = E.spin(A, 6, st, Math.random, 'miss');
    assert.equal(r.state.mode, 'challenge');
    assert.ok([1, 2, 3, 4, 5].includes(r.cue.bg), 'bg ' + r.cue.bg);
    if (!r.state.challenge.win) assert.notEqual(r.cue.bg, 5);
    st = r.state; let last, decided = false;
    while (st.mode === 'challenge') {
      last = E.spin(A, 6, st, Math.random, 'miss'); st = last.state;
      // 決着ゲーム（継続確定・再チャレンジ・終了）だけ push。ボーナスタイムのゲームには出ない
      if (last.cue.reveal) { assert.equal(last.cue.push, last.cue.heat); decided = true; }
      else assert.equal(last.cue.push, undefined);
    }
    assert.ok(decided);
  }
});

// CZ: 成否は開始時に決める。従来（1ゲームごとの抽選）と成功率・消化ゲーム数が同じか
function czRun(M, setting, legacy) {
  let st;
  if (legacy) st = Object.assign(E.initialState(), { mode: 'cz', sinceHit: 10, cz: { left: M.czGames } });
  else {
    st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
      zencho: { left: 1, total: 10, dest: 'cz', stageAt: 5, battle: false, freeze: false } });
    st = E.spin(M, setting, st, Math.random, 'miss').state;
    assert.equal(st.mode, 'cz'); assert.equal(typeof st.cz.win, 'boolean');
  }
  const win0 = st.cz.win;
  let games = 0, rare = 0, last;
  while (st.mode === 'cz') {
    last = E.spin(M, setting, st, Math.random); games++;
    if (E.RARE.includes(last.koyaku)) rare++;
    st = last.state; if (st.pending) st = E.settleStop(M, setting, st, null).state;
  }
  const won = last.cue.reveal === 'cz_win';
  if (!legacy) assert.equal(won, win0, '開始時に決めた成否どおり');
  assert.equal(last.cue.push, last.cue.heat, 'CZ の最終ゲームに push');
  return { won, games, rare };
}
for (const [key, M] of [['A', A], ['B', B]]) {
  for (const setting of [1, 6]) {
    test(`CZ の成功率・消化G数・レア小役の割合が従来と同等（${key} 設定${setting}）`, () => {
      const N = 20000, sum = legacy => {
        const t = { won: 0, games: 0, rare: 0 };
        for (let i = 0; i < N; i++) { const r = czRun(M, setting, legacy); t.won += r.won; t.games += r.games; t.rare += r.rare; }
        return t;
      };
      const o = sum(true), n = sum(false);
      assert.ok(Math.abs(o.won / N - n.won / N) < 0.02, `成功率 従来 ${o.won / N} 新 ${n.won / N}`);
      assert.ok(Math.abs(o.games / n.games - 1) < 0.03, `消化G 従来 ${o.games} 新 ${n.games}`);
      assert.ok(Math.abs(o.rare / o.games - n.rare / n.games) < 0.01, `レア率 従来 ${o.rare / o.games} 新 ${n.rare / n.games}`);
    });
  }
}

test('熱さの乱数（fxRng）を変えても結果は同じ', () => {
  const { mulberry32 } = require('../scripts/slot-sim');
  const play = fx => {
    const rng = mulberry32(42); let st = E.initialState(); const log = [];
    for (let i = 0; i < 30000; i++) {
      const lv = E.lever(B, 6, st, rng, undefined, fx);
      const r = lv.result; st = r.state;
      if (r.pendingStop) st = E.settleStop(B, 6, st, r.navi || null, rng).state;
      // 液晶ステージ（stage）は fxRng で引く見た目の示唆なので比べない（結果と秘密でない状態はすべて比べる）
      const pub = E.publicState(st); delete pub.stage;
      log.push(r.koyaku + r.payout + JSON.stringify(r.events) + JSON.stringify(pub) + (r.cue.reveal || ''));
    }
    return log;
  };
  assert.deepEqual(play(() => 0.001), play(() => 0.999));
});

test('publicState は CZ の成否・前兆の enemy を消す', () => {
  const st = Object.assign(E.initialState(), { mode: 'cz', cz: { left: 4, win: true, winLeft: 2 } });
  const p = E.publicState(st);
  assert.deepEqual(p.cz, { left: 4 });
  const z = Object.assign(E.initialState(), { mode: 'zencho',
    zencho: { left: 2, total: 10, dest: 'at', stageAt: 4, battle: true, freeze: false, enemy: 1 } });
  const j = JSON.stringify(E.publicState(z));
  for (const k of ['win', 'winLeft', 'enemy', 'dest']) assert.ok(!j.includes('"' + k + '"'), k);
  // fromData: CZ の成否は保存・復元される。壊れていれば従来の CZ に戻す
  assert.deepEqual(E.fromData(st).cz, { left: 4, win: true, winLeft: 2 });
  assert.deepEqual(E.fromData(Object.assign({}, st, { cz: { left: 4, win: true } })).cz, { left: 4 });
});

test('継続チャレンジ: 残りゲーム数は継続でも終了でも必ず 10G から始まり、1G ずつ減る', () => {
  assert.equal(SPEC.CHALLENGE_GAMES, 10);
  const seen = { true: 0, false: 0 };
  for (let i = 0; i < 2000; i++) {
    const st0 = Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 });
    let st = E.spin(A, 1, st0, Math.random, 'miss').state;
    assert.equal(st.mode, 'challenge');
    seen[st.challenge.win]++;
    assert.equal(E.publicState(st).challenge.left, 10);
    let prev = 10;
    while (st.mode === 'challenge') {
      const r = E.spin(A, 1, st, Math.random, 'miss'); st = r.state;
      if (r.cue.reveal === 'retry') { assert.equal(prev, 1); assert.equal(E.publicState(st).challenge.left, 10); prev = 10; }
      else if (st.mode === 'challenge') { assert.equal(st.challenge.left, prev - 1); prev = st.challenge.left; }
      else {
        // 継続は 7 個そろったとき、終了は 10G 消化したとき
        if (r.cue.reveal === 'continue') assert.ok(r.events.find(e => e.type === 'seven').got >= 7);
        else assert.equal(prev, 1);
      }
    }
  }
  assert.ok(seen.true > 0 && seen.false > 0);
});

// ---- 引き戻しゾーン ----
const loseChallenge = (extra) => Object.assign(E.initialState(), { mode: 'challenge', atSets: 2, atGain: 300,
  challenge: { left: 1, script: [0], got: 4, win: false, reversal: false } }, extra || {});
const hikiState = (hiki, extra) => Object.assign(E.initialState(), { mode: 'hikimodoshi', atSets: 3, atGain: 500,
  kiwami: true, hiki }, extra || {});

test('引き戻し: 継続チャレンジ失敗 → 引き戻しゾーン（A 10G / B 5G）。at_end はまだ出ない', () => {
  for (const [M, n] of [[A, 10], [B, 5]]) {
    assert.equal(M.hikiGames, n);
    const r = E.spin(M, 1, loseChallenge(), hi, 'miss');
    assert.equal(r.state.mode, 'hikimodoshi');
    assert.equal(r.state.hiki.left, n);
    assert.ok(r.events.some(e => e.type === 'hiki_start' && e.games === n));
    assert.ok(!r.events.some(e => e.type === 'at_end'));
    assert.equal(r.state.atGain, 297);
  }
});

test('エンディングは演出だけ: AT は終わらず引き戻しゾーンにも入らない（そのゲームでは）', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 50, atSets: 2, atGain: A.endingGain - 2 });
  const r = E.spin(A, 1, st, hi, 'watermelon');
  assert.equal(r.state.mode, 'at');
  assert.ok(!r.events.some(e => e.type === 'hiki_start' || e.type === 'at_end'));
  assert.ok(r.events.some(e => e.type === 'ending'));
});

test('引き戻し成功: 同じ AT の続き（atSets+1・atGain 引き継ぎ・極は解除）で決定フェーズへ', () => {
  const r = E.spin(A, 1, hikiState({ left: 3, total: 10, win: true, winLeft: 2 }), hi);
  assert.equal(r.state.mode, 'decide');
  assert.equal(r.state.atSets, 4);
  assert.equal(r.state.kiwami, false);
  assert.equal(r.state.decide.total, A.decideBase);
  assert.equal(r.state.atGain, 500 + r.payout - 3);
  assert.equal(r.state.hiki, null);
  assert.equal(r.cue.reveal, 'hiki_win');
  assert.ok(r.events.some(e => e.type === 'hiki_win'));
  assert.ok(!r.events.some(e => e.type === 'at_end'));
});

test('引き戻し失敗: ゾーンの最後で at_end（示唆つき）', () => {
  let r = E.spin(A, 1, hikiState({ left: 2, total: 10, win: false, winLeft: -1 }), hi, 'miss');
  assert.equal(r.state.mode, 'hikimodoshi'); assert.equal(r.state.hiki.left, 1);
  assert.ok(!r.events.some(e => e.type === 'at_end'));
  r = E.spin(A, 1, r.state, hi, 'miss');
  const end = r.events.find(e => e.type === 'at_end');
  assert.ok(end); assert.equal(end.sets, 3); assert.equal(end.gain, 494); assert.equal(end.kiwami, true); assert.equal(end.ending, false);
  assert.ok('endScreen' in end && 'trophy' in end);
  assert.equal(r.cue.reveal, 'hiki_lose');
  assert.equal(r.state.mode, 'normal');
});

test('引き戻し: ナビなしのベル（通常時と同じ 1/6）。ゾーン中のベルも差枚に入る', () => {
  const r = E.spin(A, 1, hikiState({ left: 5, total: 10, win: false, winLeft: -1 }), hi, 'bell');
  assert.equal(r.navi, null); assert.equal(r.state.pending.navi, false);
  assert.equal(E.settleStop(A, 1, r.state, r.state.pending.order).state.atGain, 505);
});

test('引き戻し: 失敗するゾーンでは虹（5）の熱さが出ない', () => {
  assert.equal(SPEC.HEAT.hikimodoshi.miss[5], 0);
  for (let i = 0; i < 3000; i++) {
    const r = E.spin(A, 1, hikiState({ left: 5, total: 10, win: false, winLeft: -1 }), Math.random, undefined, Math.random);
    assert.notEqual(r.cue.heat, 5);
  }
});

test('引き戻し: 決着ゲームは push を出す', () => {
  const r = E.spin(A, 1, hikiState({ left: 1, total: 10, win: false, winLeft: -1 }), hi, 'miss');
  assert.equal(r.cue.push, r.cue.heat);
});

test('引き戻し: publicState は成否を消して {left} だけ', () => {
  const p = E.publicState(hikiState({ left: 4, total: 10, win: true, winLeft: 2 }, { forceHiki: true }));
  assert.equal(p.mode, 'hikimodoshi');
  assert.deepEqual(p.hiki, { left: 4 });
  const j = JSON.stringify(p);
  for (const k of ['win', 'winLeft', 'forceHiki', 'total']) assert.ok(!j.includes('"' + k + '"'), k);
});

test('引き戻し: force=hiki で次の AT 終了は必ず引き戻し成功', () => {
  let st = Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 });
  st = E.spin(A, 1, st, hi, 'hiki').state;           // hi なので継続チャレンジは失敗
  assert.equal(st.mode, 'challenge'); assert.equal(st.challenge.win, false);
  while (st.mode === 'challenge') st = E.spin(A, 1, st, hi, 'miss').state;
  assert.equal(st.mode, 'hikimodoshi'); assert.equal(st.hiki.win, true); assert.ok(!st.forceHiki);
  let last, guard = 0;
  while (st.mode === 'hikimodoshi' && guard++ < 20) { last = E.spin(A, 1, st, hi); st = last.state; if (st.pending) st = E.settleStop(A, 1, st, null).state; }
  assert.equal(st.mode, 'decide'); assert.equal(last.cue.reveal, 'hiki_win');
});

test('引き戻し: 成功率は約15%（高設定ほど少し高い）', () => {
  for (const M of [A, B]) {
    const rate = s => { let w = 0; const N = 20000;
      for (let i = 0; i < N; i++) if (E.spin(M, s, loseChallenge(), Math.random, 'miss').state.hiki.win) w++;
      return w / N; };
    const r1 = rate(1), r6 = rate(6);
    assert.ok(r1 > 0.11 && r1 < 0.19, M.id + ' 設定1 ' + r1);
    assert.ok(r6 > 0.12 && r6 < 0.22, M.id + ' 設定6 ' + r6);
    assert.ok(r6 > r1, M.id + ' 設定差');
  }
});

test('引き戻し: ゲームごとの実際の成功率もゾーン開始時の成否と一致する（10G 回しきり）', () => {
  let w = 0; const N = 6000;
  for (let i = 0; i < N; i++) {
    let st = E.spin(A, 1, loseChallenge(), Math.random, 'miss').state;
    while (st.mode === 'hikimodoshi') { const r = E.spin(A, 1, st, Math.random); st = r.state; if (st.pending) st = E.settleStop(A, 1, st, null).state; }
    if (st.mode === 'decide') w++;
  }
  assert.ok(w / N > 0.10 && w / N < 0.19, String(w / N));
});

test('引き戻し: fromData は正しいゾーンを残し、壊れたゾーンは normal に戻す。旧列では AT 扱い', () => {
  const ok = E.fromData(hikiState({ left: 4, total: 10, win: false, winLeft: -1 }, { forceHiki: true }));
  assert.equal(ok.mode, 'hikimodoshi'); assert.equal(ok.hiki.left, 4); assert.equal(ok.forceHiki, true);
  assert.equal(E.fromData({ mode: 'hikimodoshi' }).mode, 'normal');
  assert.equal(E.fromData({ mode: 'hikimodoshi', hiki: { left: 3 } }).mode, 'normal');
  assert.equal(E.toLegacyRow(ok).mode, 'at');
});

// ---- 決定フェーズの延長 ----
test('決定フェーズ延長: 最後のゲームで延長が当たると +5G（1回だけ）→ その後 AT 本編', () => {
  let r = E.spin(A, 1, Object.assign(E.initialState(), { mode: 'decide', decide: { left: 1, total: 20 }, atSets: 1 }), hi, 'extend');
  assert.equal(r.state.mode, 'decide'); assert.equal(r.state.decide.left, 5);
  assert.ok(r.events.some(e => e.type === 'decide_extend' && e.games === 5));
  assert.equal(r.cue.reveal, 'extend');
  assert.ok(!r.events.some(e => e.type === 'decide_end'));
  let st = r.state;
  for (let i = 0; i < 4; i++) { st = E.spin(A, 1, st, hi, 'miss').state; assert.equal(st.mode, 'decide'); }
  const before = st.decide.total;
  r = E.spin(A, 1, st, hi, 'extend');   // 2回目の延長はない
  const add = r.events.filter(e => e.type === 'uwanose').reduce((a, e) => a + e.games, 0);
  assert.equal(r.state.mode, 'at'); assert.equal(r.state.atLeft, before + add);
  assert.ok(!r.events.some(e => e.type === 'decide_extend'));
});

test('決定フェーズ延長: 機種ごとの延長率どおり（A 15%/極28%・B 30%/極15%）', () => {
  for (const M of [A, B]) {
    const rate = kiwami => { let n = 0; const N = 20000;
      for (let i = 0; i < N; i++) {
        const st = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 1, total: 20 }, atSets: 1, kiwami });
        if (E.spin(M, 1, st, Math.random, 'miss').state.mode === 'decide') n++;
      } return n / N; };
    const n = rate(false), k = rate(true);
    assert.ok(Math.abs(n - M.extendRate) < 0.03, M.id + ' 通常 ' + n + ' vs ' + M.extendRate);
    assert.ok(Math.abs(k - M.extendRateKiwami) < 0.03, M.id + ' 極 ' + k + ' vs ' + M.extendRateKiwami);
    assert.ok(M.extendRate >= 0.1 && M.extendRate <= 0.35 && M.extendRateKiwami >= 0.1 && M.extendRateKiwami <= 0.35);
  }
});

// ---- 継続チャレンジの再チャレンジ ----
const failLast = extra => Object.assign(E.initialState(), { mode: 'challenge', atSets: 2, atGain: 200, kiwami: true,
  challenge: Object.assign({ left: 1, total: 10, script: [1, 0, 1, 0, 1, 0, 1, 0, 0, 0], got: 4, win: false, reversal: false }, extra) });

test('再チャレンジ: 失敗の最後のゲームで再チャレンジ → メーター 0・10G の新しいチャレンジ（極・セット数はそのまま）', () => {
  const r = E.spin(A, 1, failLast({ retry: true }), hi, 'miss');
  assert.equal(r.state.mode, 'challenge');
  assert.equal(r.state.challenge.left, 10); assert.equal(r.state.challenge.got, 0);
  assert.equal(r.state.kiwami, true); assert.equal(r.state.atSets, 2);
  assert.equal(r.cue.reveal, 'retry'); assert.equal(r.cue.push, r.cue.heat);
  assert.ok(r.events.some(e => e.type === 'challenge_retry'));
  assert.ok(!r.events.some(e => e.type === 'hiki_start' || e.type === 'at_end'));
  assert.equal(E.publicState(r.state).challenge.left, 10);
});

test('再チャレンジは1回だけ: 再チャレンジも失敗したら引き戻しゾーンへ', () => {
  let st = E.spin(A, 1, failLast({ retry: true }), hi, 'miss').state;   // hi なので新しいチャレンジも失敗
  assert.equal(st.challenge.win, false); assert.ok(!st.challenge.retry);
  let last;
  while (st.mode === 'challenge') { last = E.spin(A, 1, st, hi, 'retry'); st = last.state; }
  assert.equal(st.mode, 'hikimodoshi');
  assert.notEqual(last.cue.reveal, 'retry');
});

test('再チャレンジなしの失敗は引き戻しゾーン。その決着ゲームに虹は出ない', () => {
  const r = E.spin(A, 1, failLast({ retry: false }), hi, 'miss');
  assert.equal(r.state.mode, 'hikimodoshi'); assert.equal(r.cue.reveal, 'end');
  for (let i = 0; i < 2000; i++) assert.notEqual(E.spin(A, 1, failLast({ retry: false }), hi, 'miss', Math.random).cue.heat, 5);
});

test('再チャレンジ: 失敗するチャレンジの約15%（チャレンジ開始時に決める）', () => {
  for (const M of [A, B]) {
    let lose = 0, retry = 0;
    for (let i = 0; i < 30000; i++) {
      const c = E.spin(M, 1, Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 }), Math.random, 'miss').state.challenge;
      if (!c.win) { lose++; if (c.retry) retry++; } else assert.ok(!c.retry);
    }
    assert.ok(retry / lose > 0.12 && retry / lose < 0.18, M.id + ' ' + retry / lose);
  }
});

test('再チャレンジ: force=retry で次の失敗は再チャレンジ', () => {
  let st = E.spin(A, 1, Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 }), hi, 'retry').state;
  assert.equal(st.mode, 'challenge'); assert.equal(st.challenge.retry, true);
  const evs = [];
  while (st.mode === 'challenge' && evs.length < 40) { const r = E.spin(A, 1, st, hi, 'miss'); st = r.state; evs.push(...r.events); }
  assert.ok(evs.some(e => e.type === 'challenge_retry'));
});

test('再チャレンジ・延長: publicState に秘密を出さない・fromData は強制フラグを残す', () => {
  const p = JSON.stringify(E.publicState(failLast({ retry: true, retried: false })));
  for (const k of ['retry', 'retried', 'win', 'script']) assert.ok(!p.includes('"' + k + '"'), k);
  const st = Object.assign(failLast({ retry: true }), { forceRetry: true, forceExtend: true });
  const q = JSON.stringify(E.publicState(st));
  assert.ok(!q.includes('forceRetry') && !q.includes('forceExtend'));
  const d = E.fromData(st);
  assert.equal(d.forceRetry, true); assert.equal(d.forceExtend, true); assert.equal(d.challenge.retry, true);
});

// ---- ステージ（見た目だけの示唆。fxRng で引く）----
function stageRun(M, setting, n, seedRng, fxRng, onGame) {
  let st = E.initialState();
  for (let i = 0; i < n; i++) {
    const before = st;
    const { result: r } = E.lever(M, setting, st, seedRng, undefined, fxRng);
    st = r.state;
    if (st.pending) st = E.settleStop(M, setting, st, null, seedRng).state;
    onGame(before, r, st);
  }
}

test('ステージ: 変化は 1 段上がる・day に戻る・そのまま のどれか。cue.stageChange と一致', () => {
  const ORDER = ['day', 'evening', 'night'];
  let ups = 0, downs = 0;
  stageRun(A, 1, 60000, Math.random, Math.random, (b, r, st) => {
    const fromN = b.mode === 'normal' || b.mode === 'zencho', toN = st.mode === 'normal' || st.mode === 'zencho';
    if (!fromN || !toN || r.cue.reveal || b.stage === 'zencho' || st.stage === 'zencho') return;
    if (st.sinceHit > A.ceiling * 0.8) { assert.equal(st.stage, 'night'); return; }
    const i = ORDER.indexOf(b.stage), j = ORDER.indexOf(st.stage);
    assert.ok(j === i || j === i + 1 || j === 0, b.stage + '→' + st.stage);
    if (j === i) assert.equal(r.cue.stageChange, null);
    else if (j === i + 1) { assert.equal(r.cue.stageChange, 'up'); ups++; }
    else { assert.equal(r.cue.stageChange, 'down'); downs++; }
    assert.equal(r.cue.stage, st.stage);
  });
  assert.ok(ups > 100 && downs > 100);
});

test('ステージ: 夜ほど本物の前兆（行き先 AT/CZ）が多い', () => {
  const cnt = { day: [0, 0], evening: [0, 0], night: [0, 0] };
  stageRun(A, 1, 300000, Math.random, Math.random, (b, r, st) => {
    if (!(st.mode === 'normal' || st.mode === 'zencho') || !cnt[st.stage] || st.sinceHit > A.ceiling * 0.8) return;
    const real = st.mode === 'zencho' && (st.zencho.dest === 'at' || st.zencho.dest === 'cz');
    cnt[st.stage][0]++; if (real) cnt[st.stage][1]++;
  });
  const p = k => cnt[k][1] / cnt[k][0];
  assert.ok(p('night') > 1.5 * p('day'), `night ${p('night')} day ${p('day')}`);
  assert.ok(p('evening') > p('day'), `evening ${p('evening')} day ${p('day')}`);
});

test('ステージ: 天井の 80% を超えたら夜で固定', () => {
  for (let i = 0; i < 300; i++) {
    const st = Object.assign(E.initialState(), { sinceHit: Math.floor(A.ceiling * 0.8) + 1, stage: 'day' });
    const r = E.spin(A, 1, st, hi, 'miss', Math.random);
    assert.equal(r.state.stage, 'night');
  }
});

test('ステージ: 結果（小役・state）は fxRng によらない', () => {
  const seq = () => { let a = 12345; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; };
  const outs = [];
  for (const fx of [() => 0, () => 0.999, Math.random]) {
    const rng = seq(); const ks = [];
    stageRun(A, 1, 3000, rng, fx, (b, r, st) => ks.push(r.koyaku + st.mode + st.sinceHit));
    outs.push(ks.join());
  }
  assert.equal(outs[0], outs[1]); assert.equal(outs[1], outs[2]);
});

// ---- HP バトル（エンジンで計画・fxRng）----
function battleRun(dest, fx) {
  let st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
    zencho: { left: 20, total: 20, dest, stageAt: 5, battle: true, freeze: false } });
  const games = [];
  while (st.mode === 'zencho') {
    const r = E.spin(A, 1, st, Math.random, undefined, fx || Math.random);
    st = r.state; if (st.pending) st = E.settleStop(A, 1, st, null).state;
    if (r.cue.battle) games.push(r);
  }
  return games;
}

test('HPバトル: 長さは 3〜20G でいろいろ。cue.battle は 1,2,… と進み、battleFinal は決着ゲームだけ', () => {
  const lens = new Set();
  for (let i = 0; i < 600; i++) {
    const g = battleRun(i % 2 ? 'at' : 'fake');
    lens.add(g.length);
    g.forEach((r, k) => {
      assert.equal(r.cue.battle, k + 1);
      assert.equal(!!r.cue.battleFinal, k === g.length - 1);
      if (k === g.length - 1) assert.ok(r.cue.reveal);
    });
  }
  assert.ok([...lens].every(n => n >= 3 && n <= 20), [...lens].join());
  assert.ok(lens.size >= 15 && lens.has(3) && lens.has(20), [...lens].sort((a, b) => a - b).join());
});

test('HPバトル: 決着ゲームでちょうど KO（AT/CZ なら敵、ガセならこちら）。それまでは両方残る', () => {
  for (const dest of ['at', 'cz', 'fake']) for (let i = 0; i < 300; i++) {
    const g = battleRun(dest);
    const win = dest !== 'fake';
    g.forEach((r, k) => {
      const t = r.cue.battleTurn;
      assert.ok(t && t.exchanges && Array.isArray(t.after));
      assert.ok(t.hp.meMax > 0 && t.hp.enMax > 0);
      if (k < g.length - 1) { assert.ok(t.hp.me > 0 && t.hp.en > 0); assert.equal(t.after.length, 0); }
      else {
        assert.equal(t.hp[win ? 'en' : 'me'], 0, dest);
        assert.ok(t.hp[win ? 'me' : 'en'] > 0, dest);
      }
    });
  }
});

test('HPバトル: 長さ・展開（arc/total）を cue や publicState に出さない', () => {
  for (let i = 0; i < 200; i++) {
    let st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
      zencho: { left: 20, total: 20, dest: i % 2 ? 'at' : 'fake', stageAt: 5, battle: true, freeze: false } });
    while (st.mode === 'zencho') {
      const r = E.spin(A, 1, st, Math.random); st = r.state;
      if (st.pending) st = E.settleStop(A, 1, st, null).state;
      const j = JSON.stringify(r.cue) + (st.mode === 'zencho' ? JSON.stringify(E.publicState(st)) : '');  // decide.total は AT のもの
      for (const k of ['arc', 'total', 'battleLen', 'bs', 'bseed', 'dest']) assert.ok(!j.includes('"' + k + '"'), k);
    }
  }
});

test('HPバトル: 結果は fxRng によらない（バトルの長さ・展開も見た目だけ）', () => {
  const run = fx => { const rng = (() => { let a = 7; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; })();
    let st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
      zencho: { left: 20, total: 20, dest: 'cz', stageAt: 5, battle: true, freeze: false } });
    const log = [];
    for (let i = 0; i < 60; i++) { const r = E.spin(A, 1, st, rng, undefined, fx); st = r.state;
      if (st.pending) st = E.settleStop(A, 1, st, null, rng).state;
      log.push(r.koyaku + st.mode + JSON.stringify(r.events)); }
    return log.join(); };
  assert.equal(run(() => 0.001), run(() => 0.999));
});

// ---- 継続チャレンジのボーナスタイム ----
const bonusState = (M, script, extra) => Object.assign(E.initialState(), { mode: 'challenge', atSets: 2, atGain: 100,
  challenge: Object.assign({ left: 10, total: 10, script, got: 0, win: true, reversal: false }, extra || {}) });

test('ボーナスタイム: 7個そろった時点で継続確定、残りは 10G まで集め続け、超えた 7 × sevenOverflowGames を次の決定フェーズに上乗せ', () => {
  for (const [M, G] of [[A, 8], [B, 4]]) {
    assert.equal(M.sevenOverflowGames, G);
    let st = bonusState(M, [3, 3, 1, 2, 0, 1, 0, 0, 2, 0]);   // 3G目で7個 → ボーナスで +5 個
    const evs = []; let reachR = null, last;
    for (let g = 0; g < 10; g++) {
      last = E.spin(M, 1, st, hi, 'miss'); st = last.state; evs.push(...last.events);
      if (g === 2) reachR = last;
      if (g < 9) assert.equal(st.mode, 'challenge', 'g' + g);
    }
    assert.equal(reachR.cue.reveal, 'continue'); assert.equal(reachR.cue.push, reachR.cue.heat);
    assert.ok(reachR.events.some(e => e.type === 'continue'));
    assert.equal(evs.filter(e => e.type === 'continue').length, 1);
    assert.deepEqual(evs.filter(e => e.type === 'seven_bonus').map(e => [e.count, e.games]), [[2, 2 * G], [1, G], [2, 2 * G]]);
    const end = evs.find(e => e.type === 'challenge_bonus_end');
    assert.deepEqual([end.extra, end.games], [5, 5 * G]);
    assert.equal(st.mode, 'decide'); assert.equal(st.atSets, 3);
    assert.equal(st.decide.total, M.decideBase + 5 * G);
    assert.equal(last.cue.push, undefined, 'ボーナスタイムの最後に PUSH はない');
  }
});

test('ボーナスタイム: 7個目のゲームで超えた分も上乗せ（seven_bonus）。publicState は {left, got, bonus:true}', () => {
  const r1 = E.spin(A, 1, bonusState(A, [3, 3, 3, 0, 0, 0, 0, 0, 0, 0], { left: 8, got: 6 }), hi, 'miss');
  // played = 2 → script[2] = 3 → got 9
  assert.equal(r1.state.challenge.got, 9);
  assert.ok(r1.events.some(e => e.type === 'seven_bonus' && e.count === 2 && e.games === 2 * A.sevenOverflowGames));
  assert.deepEqual(E.publicState(r1.state).challenge, { left: 7, got: 9, bonus: true });
  const j = JSON.stringify(E.publicState(r1.state));
  for (const k of ['script', 'win', 'retry', 'reversal']) assert.ok(!j.includes('"' + k + '"'), k);
});

test('ボーナスタイム: 逆転継続（最後のゲームで7個）はボーナスなしですぐ決定フェーズ', () => {
  const st = bonusState(A, [1, 0, 1, 0, 1, 0, 1, 0, 0, 3], { left: 1, got: 4, reversal: true });
  const r = E.spin(A, 1, st, hi, 'miss');
  assert.equal(r.state.mode, 'decide'); assert.equal(r.cue.reveal, 'continue'); assert.equal(r.cue.sevenLine, true);
  assert.equal(r.state.decide.total, A.decideBase);
  assert.ok(!r.events.some(e => e.type === 'seven_bonus'));
});

test('ボーナスタイム: まれ（下位 AT のチャレンジで A 約1/8・B 約1/22。設定1）で、起きると大きい（平均 A 約47G・B 約24G）', () => {
  for (const [M, fLo, fHi, gLo, gHi] of [[A, 0.08, 0.17, 35, 60], [B, 0.025, 0.08, 17, 32]]) {
    let ch = 0, bonus = 0, sumG = 0, big = 0;
    for (let i = 0; i < 40000; i++) {
      let st = E.spin(M, 1, Object.assign(E.initialState(), { mode: 'at', atLeft: 1, atSets: 1 }), Math.random, 'miss').state;
      ch++;
      const evs = [];
      while (st.mode === 'challenge') { const r = E.spin(M, 1, st, Math.random, 'miss'); st = r.state; evs.push(...r.events); }
      const end = evs.find(e => e.type === 'challenge_bonus_end');
      if (end) { bonus++; sumG += end.games; if (end.games >= 120) big++; }
    }
    assert.ok(bonus / ch > fLo && bonus / ch < fHi, M.id + ' freq ' + bonus / ch);
    assert.ok(sumG / bonus > gLo && sumG / bonus < gHi, M.id + ' mean ' + sumG / bonus);
    if (M === A) assert.ok(big > 0, 'A でたまに 120G 以上');
  }
});

// ---- 極（上位 AT）の配分 ----
test('極の決定フェーズは decideBaseKiwami から始まる（A 約20G・B 約10G。下位 AT の数倍）', () => {
  for (const M of [A, B]) {
    assert.ok(M.decideBaseKiwami >= 2 * M.decideBase, M.id);
    const st = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1, kiwami: true,
      challenge: { left: 1, total: 10, script: [1, 0, 1, 0, 1, 0, 1, 0, 0, 3], got: 4, win: true, reversal: false } });
    const r = E.spin(M, 1, st, hi, 'miss');
    assert.equal(r.state.mode, 'decide'); assert.equal(r.state.decide.total, M.decideBaseKiwami);
  }
  assert.ok(A.decideBaseKiwami >= 18 && A.decideBaseKiwami <= 35);
  assert.ok(B.decideBaseKiwami >= 8 && B.decideBaseKiwami <= 18);
});

test('継続のたびに kiwamiOnContinue で極に昇格することがある（event kiwami_up reason continue）', () => {
  for (const M of [A, B]) {
    assert.ok(M.kiwamiOnContinue.every(p => p > 0 && p < 0.5), M.id);
    let up = 0; const N = 20000;
    for (let i = 0; i < N; i++) {
      // 終盤の継続（逆転ではない）: 最後のゲームで 7 個
      const st = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1,
        challenge: { left: 1, total: 10, script: [1, 1, 1, 1, 1, 0, 0, 0, 0, 1], got: 6, win: true, reversal: false } });
      const r = E.spin(M, 1, st, Math.random, 'miss');
      if (r.events.some(e => e.type === 'kiwami_up' && e.reason === 'continue')) { up++; assert.equal(r.state.kiwami, true); }
    }
    const p = M.kiwamiOnContinue[0];
    assert.ok(Math.abs(up / N - p) < 0.02, M.id + ' ' + up / N + ' vs ' + p);
  }
});

test('at_end の everKiwami: 一連の AT で一度でも極になったら true（引き戻しで極が解除されても）', () => {
  let st = Object.assign(E.initialState(), { mode: 'hikimodoshi', atSets: 3, atGain: 500, kiwami: true, everKiwami: true,
    hiki: { left: 3, total: 10, win: true, winLeft: 2 } });
  st = E.spin(A, 1, st, hi).state;                       // 引き戻し成功 → 極は解除
  assert.equal(st.kiwami, false); assert.equal(st.everKiwami, true);
  const end = E.spin(A, 1, Object.assign(st, { mode: 'hikimodoshi', decide: null, hiki: { left: 1, total: 10, win: false, winLeft: -1 } }), hi, 'miss')
    .events.find(e => e.type === 'at_end');
  assert.equal(end.kiwami, false); assert.equal(end.everKiwami, true);
  const st2 = Object.assign(E.initialState(), { sinceHit: A.ceiling - 1 });
  assert.equal(E.spin(A, 1, st2, hi).state.everKiwami, false);
});

// ---- リプレイ（次の1回転が無料）----
test('リプレイ: 払い出し 0・次の1回転は無料（bet 0）。freeNext と state.replay', () => {
  const r1 = E.spin(A, 1, E.initialState(), hi, 'replay');
  assert.equal(r1.koyaku, 'replay'); assert.equal(r1.payout, 0);
  assert.equal(r1.bet, 3); assert.equal(r1.freeNext, true);
  assert.equal(r1.state.replay, true);
  assert.equal(E.publicState(r1.state).replay, true);
  assert.equal(E.betOf(r1.state), 0);
  const r2 = E.spin(A, 1, r1.state, hi, 'miss');
  assert.equal(r2.bet, 0); assert.equal(r2.freeNext, false); assert.equal(r2.state.replay, false);
  assert.equal(E.betOf(r2.state), 3); assert.equal(E.betOf(E.initialState()), 3);
  // リプレイが続けば無料も続く
  const r3 = E.spin(A, 1, r1.state, hi, 'replay');
  assert.equal(r3.bet, 0); assert.equal(r3.state.replay, true);
  assert.equal(E.betOf(null), 3);
});

test('リプレイ: AT 中の差枚は「リプレイで -3、無料の回転で +払い出し」', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1, atGain: 100 });
  const r1 = E.spin(A, 1, st, hi, 'replay');
  assert.equal(r1.state.atGain, 97);
  const r2 = E.spin(A, 1, r1.state, hi, 'watermelon');
  assert.equal(r2.bet, 0); assert.equal(r2.state.atGain, 103);
});

test('リプレイ: AT が終わったゲームのリプレイでも次の1回転は無料', () => {
  const st = Object.assign(E.initialState(), { mode: 'hikimodoshi', atSets: 1, hiki: { left: 1, total: 10, win: false, winLeft: -1 } });
  const r = E.spin(A, 1, st, hi, 'replay');
  assert.ok(r.events.some(e => e.type === 'at_end'));
  assert.equal(r.state.mode, 'normal'); assert.equal(r.state.replay, true);
  assert.equal(E.fromData(r.state).replay, true);
});

test('リプレイ: 期待値は従来（3枚払い出し）と同じ（通常時 20 万G の差枚/G）', () => {
  const { mulberry32 } = require('../scripts/slot-sim');
  const rng = mulberry32(5); let st = E.initialState(), inn = 0, out = 0, n = 0, rp = 0;
  for (let i = 0; i < 200000; i++) {
    const { result: r } = E.lever(A, 1, st, rng);
    st = r.state; inn += r.bet; out += r.payout; n++;
    if (r.koyaku === 'replay') rp++;
    if (r.pendingStop) { const s = E.settleStop(A, 1, st, r.navi || null, rng); out += s.payout; st = s.state; }
  }
  // リプレイ 1 回 = 3 枚の価値: bet の合計は「3×ゲーム数 − 3×（無料の回転を使ったリプレイの回数）」
  assert.equal(inn, 3 * n - 3 * (rp - (st.replay ? 1 : 0)));
});

// ---- 決定フェーズ: 毎ゲームかならず小さく上乗せ ----
test('決定フェーズ: 毎ゲームかならず +1〜5G（極は +3〜8G）。大きい上乗せは別の抽選（small の event と通常の event）', () => {
  for (const M of [A, B]) {
    for (const kiwami of [false, true]) {
      const cnt = {}; let bigN = 0; const N = 20000;
      for (let i = 0; i < N; i++) {
        const st = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 3, total: 20 }, atSets: 1, kiwami });
        const r = E.spin(M, 1, st, Math.random, 'miss');
        const sm = r.events.filter(e => e.type === 'uwanose' && e.small);
        const bg = r.events.filter(e => e.type === 'uwanose' && !e.small);
        assert.equal(sm.length, 1);
        const g = sm[0].games;
        assert.ok(kiwami ? g >= 3 && g <= 8 : g >= 1 && g <= 5, M.id + ' ' + kiwami + ' ' + g);
        assert.equal(sm[0].phase, 'decide');
        cnt[g] = (cnt[g] || 0) + 1;
        if (bg.length) { bigN++; assert.ok(bg[0].games >= 10); }
        assert.equal(r.state.decide.total, 20 + g + (bg.length ? bg[0].games : 0));
      }
      const lo = kiwami ? 3 : 1, hi2 = kiwami ? 8 : 5;
      assert.ok(cnt[lo] > cnt[hi2], '小さい方が多い');
      assert.ok(bigN / N < 0.05, '大きい上乗せはまれ ' + bigN / N);
    }
  }
});

test('決定フェーズ: 熱さは大きい上乗せで決まる（小さい上乗せだけのゲームに虹なし）', () => {
  for (let i = 0; i < 5000; i++) {
    const st = Object.assign(E.initialState(), { mode: 'decide', decide: { left: 3, total: 20 }, atSets: 1 });
    const r = E.spin(A, 1, st, Math.random, 'miss', Math.random);
    if (!r.events.some(e => e.type === 'uwanose' && !e.small)) assert.notEqual(r.cue.heat, 5);
  }
});

// ---- 通常時のサプライズナビ ----
test('サプライズナビ: 通常時・前兆中の押し順ベルで、本物の前兆ほど出やすい（約15% / 約2%）', () => {
  for (const M of [A, B]) {
    assert.ok(M.surpriseNavi && M.surpriseNavi.hit > M.surpriseNavi.miss);
    const rate = dest => { let n = 0; const N = 20000;
      for (let i = 0; i < N; i++) {
        const st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
          zencho: { left: 15, total: 20, dest, stageAt: 3, battle: false, freeze: false } });
        const r = E.spin(M, 1, st, Math.random, 'bell');
        if (r.cue.surpriseNavi) {
          n++;
          assert.deepEqual(r.navi, r.state.pending.order); assert.equal(r.state.pending.navi, true);
          assert.equal(r.state.pending.at, false, 'AT ではないので差枚には数えない');
          assert.deepEqual(E.publicState(r.state).pending.order, r.navi);
        } else assert.equal(r.navi, null);
      } return n / N; };
    const hit = rate('at'), miss = rate('fake');
    assert.ok(Math.abs(hit - M.surpriseNavi.hit) < 0.02, M.id + ' hit ' + hit);
    assert.ok(Math.abs(miss - M.surpriseNavi.miss) < 0.01, M.id + ' miss ' + miss);
  }
});

test('サプライズナビ: 押し順ベル以外・CZ 中には出ない', () => {
  for (let i = 0; i < 3000; i++) {
    const st = Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
      zencho: { left: 15, total: 20, dest: 'at', stageAt: 3, battle: false, freeze: false } });
    for (const k of ['miss', 'replay', 'cherry']) assert.ok(!E.spin(A, 1, st, Math.random, k).cue.surpriseNavi);
    const cz = Object.assign(E.initialState(), { mode: 'cz', cz: { left: 5, win: true, winLeft: 0 } });
    const r = E.spin(A, 1, cz, Math.random, 'bell');
    assert.ok(!r.cue.surpriseNavi); assert.equal(r.navi, null);
  }
});

// ---- AT 中のナビ消失 ----
test('ナビ消失: 隠れたベルはどの押し順でも 8 枚（pending.autoHit）。publicState に正解を出さない', () => {
  let hidden = 0;
  for (let i = 0; i < 20000 && hidden < 50; i++) {
    const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1, atGain: 100 });
    const r = E.spin(A, 1, st, Math.random, 'bell', Math.random);
    if (!r.cue.naviHidden) { assert.deepEqual(r.navi, r.state.pending.order); continue; }
    hidden++;
    assert.equal(r.navi, null);
    assert.equal(r.state.pending.autoHit, true);
    assert.equal(E.publicState(r.state).pending.order, undefined);
    for (const ord of [[0, 1, 2], [2, 1, 0], null]) {
      const s = E.settleStop(A, 1, r.state, ord);
      assert.equal(s.payout, 8); assert.equal(s.correct, true);
      assert.equal(s.state.atGain, 97 + 8);
    }
    assert.equal(E.fromData(r.state).pending.autoHit, true);
  }
  assert.ok(hidden > 0);
});

test('ナビ消失: 上乗せ・極昇格のあるゲームは約25%、それ以外は約1.5%。ナビのない場面・ベル以外では出ない', () => {
  const rate = (st, force, pred) => { let n = 0, m = 0;
    for (let i = 0; i < 40000; i++) {
      const r = E.spin(A, 1, Object.assign(E.initialState(), st), Math.random, force, Math.random);
      if (!pred(r)) continue;
      m++; if (r.cue.naviHidden) n++;
    } return n / m; };
  const up = r => r.events.some(e => (e.type === 'uwanose' && !e.small) || e.type === 'kiwami_up');
  // 決定フェーズの大きい上乗せ・AT 本編の通常のベル
  const dec = { mode: 'decide', decide: { left: 5, total: 20 }, atSets: 1 };
  const hit = rate(dec, 'bell', up), miss = rate({ mode: 'at', atLeft: 30, atSets: 1 }, 'bell', r => !up(r));
  assert.ok(Math.abs(hit - A.naviHide.hit) < 0.08, 'hit ' + hit);
  assert.ok(Math.abs(miss - A.naviHide.miss) < 0.006, 'miss ' + miss);
  for (let i = 0; i < 3000; i++) {
    assert.ok(!E.spin(A, 1, Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1 }), Math.random, 'miss', Math.random).cue.naviHidden);
    assert.ok(!E.spin(A, 1, E.initialState(), Math.random, 'bell', Math.random).cue.naviHidden);
  }
});

// ---- AT 中のチャンス目からの昇格バトル（数ゲームかけて決着。勝てば極） ----
{
  const { mulberry32 } = require('../scripts/slot-sim');
  const lo = () => 0.0001;
  const atSt = (atLeft, extra) => Object.assign(E.initialState(), { mode: 'at', atLeft, atSets: 1 }, extra || {});
  // 昇格バトルを始めて、決着まで 'miss' で回す
  const playPromo = (win, atLeft, fx) => {
    const r0 = E.spin(A, 1, atSt(atLeft), win ? lo : hi, 'chance', fx);
    const games = [r0];
    let st = r0.state;
    for (let i = 0; i < 20 && st.promo; i++) { const r = E.spin(A, 1, st, hi, 'miss', fx); games.push(r); st = r.state; }
    return { r0, games, st };
  };

  test('昇格バトル: AT 本編のチャンス目で始まり、L(5〜20)G 続いて決着ゲームで KO。勝てば kiwami_up reason battle', () => {
    for (const win of [true, false]) {
      for (let k = 0; k < 30; k++) {
        const { r0, games, st } = playPromo(win, 40, mulberry32(k + 1));
        assert.ok(!r0.events.some(e => e.type === 'kiwami_up'), '開始ゲームではまだ昇格しない');
        assert.equal(r0.cue.promoStart, true);
        assert.ok(!r0.cue.promoBattle);
        const L = r0.state.promo.total;
        assert.ok(L >= 5 && L <= 20, 'L ' + L);
        assert.equal(r0.state.promo.win, win);
        const bg = games.slice(1);
        assert.equal(bg.length, L);
        bg.forEach((g, i) => {
          assert.equal(g.cue.promoBattle, true);
          assert.equal(g.cue.battle, i + 1);
          assert.ok([1, 2, 3].includes(g.cue.enemy));
          assert.ok(g.cue.battleTurn && g.cue.battleTurn.hp);
          assert.equal(!!g.cue.battleFinal, i === L - 1);
          const up = g.events.some(e => e.type === 'kiwami_up' && e.reason === 'battle');
          const lose = g.events.some(e => e.type === 'promo_lose');
          if (i < L - 1) { assert.ok(!up && !lose); assert.equal(g.state.kiwami, false); }
          else { assert.equal(up, win); assert.equal(lose, !win); assert.equal(g.state.kiwami, win); }
        });
        const last = bg[L - 1].cue.battleTurn.hp;
        if (win) assert.equal(last.en, 0); else assert.equal(last.me, 0);
        assert.ok(last.me > 0 || last.en > 0);
        assert.equal(st.promo, null);
        assert.equal(st.mode, 'at', 'AT 本編は続く');
        assert.equal(st.atLeft, r0.state.atLeft - L);
      }
    }
  });

  test('昇格バトル中のチャンス目は仲間の参戦専用（新しいバトル・上乗せ・極昇格なし。仲間が 1 人駆けつけて連携攻撃）', () => {
    const r0 = E.spin(A, 1, atSt(40), lo, 'chance', mulberry32(3));
    const p = r0.state.promo;
    const r1 = E.spin(A, 1, r0.state, lo, 'chance', mulberry32(4));
    assert.equal(r1.state.promo.total, p.total);
    assert.equal(r1.state.promo.left, p.left - 1);
    assert.ok(!r1.cue.promoStart);
    assert.ok(!r1.events.some(e => e.type === 'uwanose'), 'バトル中のチャンス目は上乗せしない');
    assert.ok(!r1.events.some(e => e.type === 'kiwami_up'));
    assert.equal(r1.payout, SPEC.PAYOUT.chance);
    const bt = r1.cue.battleTurn;
    assert.ok(bt.joins.some(j => j.at === 'stop3'));
    assert.ok(bt.exchanges.stop3.some(x => x.link && x.who === 'ally'));
  });

  test('昇格バトルの長さは残り G 以下。残り 3G 未満ならそのゲームで 1G の決戦', () => {
    for (let k = 0; k < 200; k++) {
      const a = 4 + (k % 6);
      const r = E.spin(A, 1, atSt(a), hi, 'chance', mulberry32(k));
      assert.ok(r.state.promo.total <= r.state.atLeft, 'L ' + r.state.promo.total + ' atLeft ' + r.state.atLeft);
      assert.ok(r.state.promo.total >= 3);
    }
    const A0 = Object.assign({}, A, { atUwanose: Object.assign({}, A.atUwanose, { chance: [0, 0] }) });   // 上乗せで残りが増えないように
    for (const win of [true, false]) for (const a of [1, 2, 3]) {
      const r = E.spin(A0, 1, atSt(a), win ? lo : hi, 'chance', mulberry32(a));
      assert.equal(r.state.promo, null);
      assert.equal(r.cue.promoBattle, true); assert.equal(r.cue.battle, 1); assert.equal(r.cue.battleFinal, true);
      assert.equal(r.events.some(e => e.type === 'kiwami_up' && e.reason === 'battle'), win);
      assert.equal(r.events.some(e => e.type === 'promo_lose'), !win);
      const hp = r.cue.battleTurn.hp;
      if (win) assert.equal(hp.en, 0); else assert.equal(hp.me, 0);
      if (a === 1) { assert.equal(r.state.mode, 'challenge'); assert.equal(r.state.kiwami, win, '継続チャレンジの前に極が決まる'); }
    }
  });

  test('昇格バトルの途中で AT 本編が終わるなら、そのゲームで決着させる', () => {
    const r0 = E.spin(A, 1, atSt(40), lo, 'chance', mulberry32(9));
    const st = Object.assign({}, r0.state, { atLeft: 1 });
    const r = E.spin(A, 1, st, hi, 'miss', mulberry32(10));
    assert.equal(r.cue.battleFinal, true);
    assert.ok(r.events.some(e => e.type === 'kiwami_up' && e.reason === 'battle'));
    assert.equal(r.state.mode, 'challenge');
    assert.equal(r.cue.battleTurn.hp.en, 0);
  });

  test('昇格バトルの結果・小役は fxRng に左右されない（同じ rng なら同じ結果）', () => {
    const play = fxSeed => {
      const rng = mulberry32(77), fx = mulberry32(fxSeed);
      let st = atSt(200); const log = [];
      for (let i = 0; i < 3000 && st.mode !== 'normal'; i++) {
        const r = E.lever(A, 6, st, rng, i % 37 === 0 ? 'chance' : undefined, fx).result;
        st = r.state;
        log.push(r.koyaku + ':' + r.events.map(e => e.type + (e.reason || '')).join(','));
        if (r.pendingStop) st = E.settleStop(A, 6, st, r.navi || [0, 1, 2], rng).state;
      }
      return log;
    };
    const a = play(1), b = play(2);
    assert.deepEqual(a, b);
    assert.ok(a.some(x => x.includes('kiwami_upbattle') || x.includes('promo_lose')));
  });

  test('昇格バトル: publicState は promo を出さない。fromData は promo を検査する', () => {
    const r0 = E.spin(A, 1, atSt(40), lo, 'chance', mulberry32(3));
    const r1 = E.spin(A, 1, r0.state, hi, 'miss', mulberry32(4));
    assert.ok(r1.state.promo && r1.state.promo.bs);
    const p = E.publicState(r1.state);
    assert.equal(p.promo, undefined);
    assert.ok(!JSON.stringify(p).includes('win'));
    const back = E.fromData(JSON.parse(JSON.stringify(r1.state)));
    assert.deepEqual(back.promo, r1.state.promo);
    assert.equal(E.fromData(Object.assign({}, r1.state, { promo: { left: 'x' } })).promo, null);
    assert.equal(E.fromData(Object.assign({}, r1.state, { promo: Object.assign({}, r1.state.promo, { win: 1 }) })).promo, null);
    assert.equal(E.fromData(Object.assign({}, r1.state, { mode: 'normal' })).promo, null);
    // 続きから回しても同じ展開
    const c1 = E.spin(A, 1, r1.state, hi, 'miss', mulberry32(5)), c2 = E.spin(A, 1, back, hi, 'miss', mulberry32(5));
    assert.deepEqual(c1.cue.battleTurn, c2.cue.battleTurn);
  });
}

// ---- 先読みカウントダウン（前兆が本物ほど始まりやすい。0 は本物なら前兆の決着ゲーム） ----
{
  const { mulberry32 } = require('../scripts/slot-sim');
  const CD = SPEC.COUNTDOWN;
  const zst = (dest, left) => Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
    zencho: { left, total: 20, dest, stageAt: 1, battle: false, freeze: false } });

  test('カウントダウン: 本物の前兆（行き先 at/cz）では N = 残り G で始まり、0 は決着ゲーム（reveal）に来る', () => {
    for (const dest of ['at', 'cz']) for (const left of [4, 5, 6]) {
      let st = zst(dest, left);
      const r0 = E.spin(A, 1, st, hi, 'miss', () => 0);
      assert.equal(r0.cue.countdown, left - 1);
      st = r0.state;
      let n = left - 1;
      while (n > 0) {
        const r = E.spin(A, 1, st, hi, 'miss', () => 0.5);
        n--;
        assert.equal(r.cue.countdown, n);
        assert.equal(!!r.cue.reveal, n === 0, '0 のゲーム = 決着');
        st = r.state;
      }
      assert.equal(st.cd, null);
    }
    // 残りが 3G 未満・6G 以上の本物の前兆では始めない
    for (const left of [2, 3, 7, 20]) assert.equal(E.spin(A, 1, zst('at', left), hi, 'miss', () => 0).cue.countdown, undefined);
  });

  test('カウントダウン: 始まる割合は本物の前兆ほど高い（per game の表どおり）。ガセは通常時の 0.8%', () => {
    const rate = (mk, n) => { let c = 0; for (let i = 0; i < n; i++) if (typeof E.spin(A, 1, mk(), hi, 'miss', Math.random).cue.countdown === 'number') c++; return c / n; };
    for (const left of [3, 4, 5]) {
      const r = rate(() => zst('at', left + 1), 20000);
      assert.ok(Math.abs(r - CD.hit[left]) < 0.012, left + ': ' + r);
    }
    const m = rate(() => E.initialState(), 60000);
    assert.ok(Math.abs(m - CD.miss) < 0.002, 'miss ' + m);
    assert.equal(rate(() => zst('fake', 5), 5000), 0, 'ガセ前兆の中では始めない');
    assert.ok(CD.hit[3] > CD.miss * 10);
  });

  test('カウントダウン: AT/CZ の開始を越えて続かない・publicState に出さない・fromData で検査', () => {
    const rng = mulberry32(11), fx = mulberry32(12);
    let st = E.initialState(), started = 0, real = 0;
    for (let i = 0; i < 300000; i++) {
      const r = E.lever(A, 6, st, rng, undefined, fx).result;
      if (r.state.mode !== 'normal' && r.state.mode !== 'zencho') assert.equal(r.state.cd, null);
      if (typeof r.cue.countdown === 'number') {
        if (st.cd == null) { started++; if (r.state.mode === 'zencho' && r.state.zencho.dest !== 'fake') real++; }
        assert.ok(r.cue.countdown >= 0 && r.cue.countdown <= 5);
        const p = E.publicState(r.state);
        assert.equal(p.cd, undefined);
      }
      st = r.state;
      if (r.pendingStop) st = E.settleStop(A, 6, st, r.navi || [0, 1, 2], rng).state;
    }
    assert.ok(started > 100 && real > 0, started + ' ' + real);
    const s1 = E.spin(A, 1, E.initialState(), hi, 'miss', () => 0).state;
    assert.equal(s1.cd.n, 3);
    assert.deepEqual(E.fromData(JSON.parse(JSON.stringify(s1))).cd, s1.cd);
    assert.equal(E.fromData(Object.assign({}, s1, { cd: { n: 'x' } })).cd, null);
    assert.equal(E.fromData(Object.assign({}, s1, { cd: { n: 9 } })).cd, null);
    assert.equal(E.fromData(Object.assign({}, s1, { mode: 'at', atLeft: 5 })).cd, null);
  });

  test('カウントダウン: 結果は fxRng に左右されない', () => {
    const play = f => { const rng = mulberry32(21), fx = mulberry32(f); let st = E.initialState(); const log = [];
      for (let i = 0; i < 20000; i++) { const r = E.lever(A, 6, st, rng, undefined, fx).result;
        log.push(r.koyaku + r.events.map(e => e.type).join(',')); st = r.state;
        if (r.pendingStop) st = E.settleStop(A, 6, st, r.navi || [0, 1, 2], rng).state; }
      return log; };
    assert.deepEqual(play(1), play(2));
  });
}

// ---- バトルの拡張（最大 20G・仲間・バトル中のチャンス目）----
{
  const { mulberry32 } = require('../scripts/slot-sim');
  const zb = (dest, extra) => Object.assign(E.initialState(), { mode: 'zencho', sinceHit: 10,
    zencho: Object.assign({ left: 20, total: 20, dest, stageAt: 19, battle: true, battleLen: 20, freeze: false }, extra || {}) });

  test('前兆バトル（台本から）: 長さ 3〜20G・前置き 3G 以上・バトル中は前兆ステージ・決着ゲームでちょうど KO', () => {
    const lens = [];
    for (let i = 0; i < 600; i++) {
      const dest = ['at', 'cz', 'fake'][i % 3];
      let st = E.spin(A, 1, E.initialState(), Math.random, dest === 'at' ? 'zencho_at' : dest === 'cz' ? 'cz' : 'zencho_fake').state;
      if (st.mode !== 'zencho' || !st.zencho.battle) continue;
      let lead = 0; const games = [];
      while (st.mode === 'zencho') {
        const r = E.spin(A, 1, st, Math.random); st = r.state;
        if (st.pending) st = E.settleStop(A, 1, st, null).state;
        if (r.cue.battle) { games.push(r); assert.equal(r.cue.stage === 'zencho' || !!r.cue.reveal, true, 'バトル中は前兆ステージ'); }
        else { assert.equal(games.length, 0, 'バトルは前兆の最後まで続く'); lead++; }
      }
      assert.ok(lead >= 2, 'lead ' + lead);   // 前兆に入ったゲーム（通常時）＋前置き
      lens.push(games.length);
      const last = games[games.length - 1].cue.battleTurn.hp;
      if (dest === 'fake') assert.equal(last.me, 0); else assert.equal(last.en, 0);
      games.slice(0, -1).forEach(r => assert.ok(r.cue.battleTurn.hp.me > 0 && r.cue.battleTurn.hp.en > 0));
    }
    assert.ok(lens.length > 150);
    assert.ok(Math.min(...lens) >= 3 && Math.max(...lens) <= 20);
    assert.ok(lens.filter(n => n >= 15).length > 0, '長いバトルも出る');
  });

  test('バトル中のチャンス目は約 8 倍（前兆バトル・昇格バトル）。バトル外の前兆中はふつう', () => {
    assert.equal(A.battleChanceMult, 8); assert.equal(B.battleChanceMult, 8);
    const rate = mk => { let c = 0, n = 0; for (let i = 0; i < 40000; i++) { const r = E.spin(A, 1, mk(), Math.random); n++; if (r.koyaku === 'chance') c++; } return c / n; };
    const base = A.chance[0];
    const zBattle = rate(() => zb('fake'));
    const zPlain = rate(() => zb('fake', { battle: false }));
    const promo = rate(() => Object.assign(E.initialState(), { mode: 'at', atLeft: 100, atSets: 1,
      promo: { left: 15, total: 20, win: false, enemy: 2, bseed: 5, bs: null } }));
    assert.ok(Math.abs(zBattle / base - 8) < 1.3, 'zencho battle ' + zBattle / base);
    assert.ok(Math.abs(promo / base - 8) < 1.3, 'promo ' + promo / base);
    assert.ok(zPlain / base < 1.8, 'zencho plain ' + zPlain / base);
  });

  test('バトル中のチャンス目: 通常の効果なし（AT/CZ・上乗せ・極昇格・新しいバトルなし）。仲間が駆けつけて連携攻撃・払い出しは 1', () => {
    for (let i = 0; i < 300; i++) {
      const r = E.spin(A, 1 + (i % 6), zb(i % 2 ? 'at' : 'fake', { left: 10 }), Math.random, 'chance');
      assert.deepEqual(r.events, []);
      assert.equal(r.state.mode, 'zencho');
      assert.equal(r.payout, SPEC.PAYOUT.chance);
      const bt = r.cue.battleTurn;
      assert.ok(bt.joins.some(j => j.at === 'stop3'));
      assert.ok(bt.allies.length >= 1);
      assert.equal(bt.exchanges.stop3.filter(x => x.link).length, bt.allies.length + 1);
    }
    for (const M of [A, B]) for (let i = 0; i < 300; i++) {
      const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 50, atSets: 1,
        promo: { left: 8, total: 12, win: i % 2 === 0, enemy: 2, bseed: i, bs: null } });
      const r = E.spin(M, 6, st, () => 0.0001, 'chance');
      assert.ok(!r.events.some(e => e.type === 'uwanose' || e.type === 'kiwami_up'), JSON.stringify(r.events));
      assert.equal(r.state.atLeft, 49);
      assert.equal(r.state.promo.total, 12);
      assert.ok(r.cue.battleTurn.joins.length >= 1);
    }
  });

  test('cue.battleTurn: allies / joins / gauge / enemyCharge / combo / phase（消化ゲーム数だけ）を毎ゲーム出す', () => {
    for (let i = 0; i < 100; i++) {
      let st = zb(i % 2 ? 'at' : 'fake'), g = 0, prevAllies = 0;
      while (st.mode === 'zencho') {
        const r = E.spin(A, 1, st, Math.random); st = r.state;
        if (st.pending) st = E.settleStop(A, 1, st, null).state;
        const bt = r.cue.battleTurn;
        g++;
        assert.ok(Array.isArray(bt.allies) && Array.isArray(bt.joins));
        assert.equal(bt.allies.length, prevAllies + bt.joins.length);
        bt.allies.forEach((a, k) => { assert.equal(a.slot, k); assert.ok(['combo', 'magic', 'counter'].includes(a.style)); });
        bt.joins.forEach(j => assert.ok(['start', 'stop1', 'stop2', 'stop3'].includes(j.at)));
        if (r.koyaku === 'chance' && prevAllies < 3) assert.ok(bt.joins.some(j => j.at === 'stop3'));
        assert.ok(Number.isInteger(bt.gauge) && bt.gauge >= 0 && bt.gauge <= 99);
        assert.equal(typeof bt.enemyCharge, 'boolean');
        assert.ok(Number.isInteger(bt.combo) && bt.combo >= 0);
        assert.equal(bt.phase, g <= 3 ? 'early' : g <= 9 ? 'mid' : 'late');
        prevAllies = bt.allies.length;
      }
      assert.equal(g, 20);
    }
  });

  test('バトルの cue・publicState に長さ・残り・勝敗・計画を出さない', () => {
    for (let i = 0; i < 150; i++) {
      let st = i % 3 === 2 ? Object.assign(E.initialState(), { mode: 'at', atLeft: 60, atSets: 1 }) : zb(i % 2 ? 'at' : 'fake');
      if (st.mode === 'at') st = E.spin(A, 1, st, () => 0.0001, 'chance').state;
      for (let g = 0; g < 22 && (st.mode === 'zencho' || (st.mode === 'at' && st.promo)); g++) {
        const r = E.spin(A, 1, st, Math.random); st = r.state;
        if (st.pending) st = E.settleStop(A, 1, st, null).state;
        const j = JSON.stringify(r.cue) + (st.mode === 'zencho' || st.mode === 'at' ? JSON.stringify(E.publicState(st)) : '');
        for (const k of ['arc', 'total', 'battleLen', 'bs', 'bseed', 'dest', 'win', 'left', 'remaining', 'fMe', 'fEn', 'wMe', 'wEn', 'played', 'len']) {
          if (k === 'left' && st.mode === 'at') continue;   // AT 本編の publicState は decide/challenge 側の left を持ちうる
          assert.ok(!JSON.stringify(r.cue).includes('"' + k + '"'), 'cue ' + k);
          if (st.mode === 'zencho') assert.ok(!j.includes('"' + k + '"'), k);
        }
      }
    }
  });

  test('結果は fxRng によらない（長い前兆バトル・バトル中のチャンス目 8 倍を含む通常時の長い回し）', () => {
    const play = fxSeed => {
      const rng = mulberry32(4242), fx = mulberry32(fxSeed);
      let st = E.initialState(); const log = [];
      for (let i = 0; i < 20000; i++) {
        const r = E.lever(A, 6, st, rng, undefined, fx).result;
        st = r.state;
        log.push(r.koyaku + st.mode + r.events.map(e => e.type).join(','));
        if (r.pendingStop) st = E.settleStop(A, 6, st, r.navi || null, rng).state;
      }
      return log.join('|');
    };
    assert.equal(play(1), play(99));
  });
}

test('天井: A 1200G・B 600G、天井の AT は約 50% で極（kiwami_up reason ceiling）', () => {
  assert.equal(A.ceiling, 1200); assert.equal(B.ceiling, 600);
  let kw = 0, n = 0;
  const r0 = (() => { let s = 12345; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; })();
  for (let i = 0; i < 2000; i++) {
    const st = Object.assign(E.initialState(), { sinceHit: A.ceiling - 1 });
    const r = E.spin(A, 1, st, r0, 'miss');
    const at = r.events.find(e => e.type === 'at_start');
    if (!at || !at.ceiling) continue;
    n++;
    if (at.kiwami) { kw++; assert.ok(r.events.some(e => e.type === 'kiwami_up' && e.reason === 'ceiling')); assert.equal(r.state.kiwami, true); }
  }
  assert.ok(n > 1500);
  assert.ok(kw / n > 0.44 && kw / n < 0.56, 'rate ' + kw / n);
});

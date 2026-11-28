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
  assert.ok(['decide', 'at', 'challenge', 'normal'].includes(st.mode));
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
  assert.equal(r.state.mode, 'at'); assert.equal(r.state.atLeft, 55);
  assert.ok(r.events.some(e => e.type === 'decide_end' && e.games === 55));
});

test('AT 中の押し順ベルはナビが出る', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 30, atSets: 1 });
  const r = E.spin(A, 1, st, hi, 'bell');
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

test('エンディング: 差枚が endingGain に届いたら AT 終了', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 50, atSets: 2, atGain: A.endingGain - 2 });
  const r = E.spin(A, 1, st, hi, 'watermelon'); // +6-3 = +3 → 到達
  assert.ok(r.events.some(e => e.type === 'ending'));
  const end = r.events.find(e => e.type === 'at_end');
  assert.ok(end && end.ending === true && end.gain >= A.endingGain);
  assert.equal(r.state.mode, 'normal');
});

test('AT 終了の event に設定示唆が付く', () => {
  const st = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1,
    challenge: { left: 1, script: [0], got: 4, win: false, reversal: false } });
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
  assert.ok(['normal', 'zencho', 'cz', 'decide', 'at', 'challenge'].includes(st.mode));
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

test('エンディング: settleStop のベルで到達しても AT 終了', () => {
  const st = Object.assign(E.initialState(), { mode: 'at', atLeft: 50, atSets: 2, atGain: A.endingGain - 4 });
  const r = E.spin(A, 1, st, hi, 'bell');
  assert.equal(r.state.mode, 'at');
  const s = E.settleStop(A, 1, r.state, r.state.pending.order, hi);
  assert.ok(s.events.some(e => e.type === 'ending'));
  const end = s.events.find(e => e.type === 'at_end');
  assert.ok(end && end.ending === true && end.gain >= A.endingGain);
  assert.equal(s.state.mode, 'normal'); assert.equal(s.state.pending, null);
});

test('AT が終わったゲームのベルは pending が残り、あとで精算できる', () => {
  const st = Object.assign(E.initialState(), { mode: 'challenge', atSets: 1,
    challenge: { left: 1, script: [0], got: 4, win: false, reversal: false } });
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

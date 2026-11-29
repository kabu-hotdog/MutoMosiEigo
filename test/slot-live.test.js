const test = require('node:test');
const assert = require('node:assert/strict');
const SPEC = require('../js/slot-spec');
const E = require('../js/slot-engine');
const Live = require('../server/slot-live');

const KEYS = ['userId', 'username', 'avatar', 'machineId', 'status', 'kiwami', 'sets', 'gain', 'sinceHit', 'sevens', 'ago', 'stage', 'model', 'net'];
const row = (extra) => Object.assign({ user_id: 7, machine_id: 3, username: 'たろう', avatar: '🐸', ago: '12.6' }, extra);
const st = (extra) => Object.assign(E.initialState(), extra);
function noSecrets(o) {
  for (const k of Object.keys(o)) assert.ok(KEYS.includes(k), 'unexpected key ' + k);
  const j = JSON.stringify(o);
  for (const w of ['"zencho":', 'dest', 'script', 'order', 'win', 'promo', '"cd"', 'battle', 'navi', 'pending', 'force', 'decide', '"hiki":'])
    assert.ok(!j.includes(w), 'leak ' + w + ' in ' + j);
}

test('前兆は通常に見え、秘密（行き先・バトル・カウントダウン・押し順・昇格バトル）を出さない', () => {
  const s = st({ mode: 'zencho', stage: 'zencho', sinceHit: 120,
    zencho: { dest: 'at', left: 5, battle: true, battleLen: 3, win: true },
    cd: { n: 3 }, pending: { order: [2, 1, 0], navi: false }, promo: { win: true, total: 4 }, forceHiki: true, forceRetry: true });
  const o = Live.liveSummary(row(), s);
  assert.equal(o.status, 'normal');
  assert.equal(o.stage, 'zencho');          // 本人の液晶に出ている前兆ステージ（公開 state の stage）
  assert.equal(o.sinceHit, 120);
  assert.equal(o.ago, 13);
  assert.equal(o.kiwami, false);
  noSecrets(o);
});

test('通常時のステージ（昼・夕方・夜）だけ出す。前兆なしで normal のまま', () => {
  for (const g of ['day', 'evening', 'night']) assert.equal(Live.liveSummary(row(), st({ stage: g })).stage, g);
  assert.equal(Live.liveSummary(row(), st({ stage: 'weird' })).stage, 'day');
});

test('CZ・引き戻しは成否を出さない。AT 中はステージを出さない', () => {
  const cz = Live.liveSummary(row(), st({ mode: 'cz', cz: { left: 4, win: true, winLeft: 2 } }));
  assert.equal(cz.status, 'cz'); assert.equal(cz.stage, undefined); noSecrets(cz);
  const hk = Live.liveSummary(row(), st({ mode: 'hikimodoshi', hiki: { left: 3, win: true, winLeft: 1 }, atSets: 2, atGain: 300 }));
  assert.equal(hk.status, 'hiki'); noSecrets(hk);
});

test('AT（decide/at）・極・継続チャレンジ・ボーナス', () => {
  const at = Live.liveSummary(row(), st({ mode: 'at', atLeft: 20, atSets: 3, atGain: 456, kiwami: true, promo: { win: false, total: 2 } }));
  assert.deepEqual([at.status, at.sets, at.gain, at.kiwami], ['at', 3, 456, true]); noSecrets(at);
  const dc = Live.liveSummary(row(), st({ mode: 'decide', decide: { left: 3, games: 30 }, atSets: 1 }));
  assert.equal(dc.status, 'at'); noSecrets(dc);
  const ch = Live.liveSummary(row(), st({ mode: 'challenge', atSets: 2, challenge: { left: 6, got: 4, win: true, script: [1, 2], retry: true } }));
  assert.deepEqual([ch.status, ch.sevens], ['challenge', 4]); noSecrets(ch);
  const bn = Live.liveSummary(row(), st({ mode: 'challenge', challenge: { left: 3, got: 8, bonus: true, script: [] } }));
  assert.deepEqual([bn.status, bn.sevens], ['bonus', 8]); noSecrets(bn);
});

test('実際に回した state でも秘密が出ない（1000G 分）', () => {
  let s = E.initialState();
  const A = SPEC.MODELS.A;
  for (let i = 0; i < 1000; i++) {
    const r = E.lever(A, 6, s, Math.random);
    s = r.result.state;
    noSecrets(Live.liveSummary(row(), s));
    if (r.result.pendingStop) s = E.settleStop(A, 6, s, [0, 1, 2], Math.random).state;
  }
});

test('合図: 1 秒に 1 回まで・間の分は最後に 1 回・失敗しても投げない', async () => {
  let t = 0; const sent = [];
  const fakeFetch = async (url, init) => { sent.push(JSON.parse(init.body)); if (sent.length === 1) throw new Error('down'); };
  const ping = Live.createPinger({ fetch: fakeFetch, now: () => t, minGap: 1000, url: 'http://x', key: 'k' });
  await ping(1);                      // 送る（失敗するが投げない）
  t = 100; await ping(2); t = 200; await ping(3);   // まとめて後で 1 回
  assert.equal(sent.length, 1);
  await new Promise(r => setTimeout(r, 950));
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].messages[0], { topic: 'slot-live', event: 'changed', payload: { m: 3 }, private: false });
  assert.deepEqual(Live.createPinger({ fetch: null })(1) instanceof Promise, true);
});

test('合図: 遅いときは timeout で打ち切る', async () => {
  let aborted = false;
  const slow = (url, init) => new Promise((res, rej) => init.signal.addEventListener('abort', () => { aborted = true; rej(new Error('abort')); }));
  const t0 = Date.now();
  await Live.createPinger({ fetch: slow, timeout: 100 })(1);
  assert.ok(aborted && Date.now() - t0 < 1000);
});

test('差枚・台の種類を出す', () => {
  assert.equal(Live.liveSummary(row({ net: -45 }), st()).net, -45);
  assert.equal(Live.liveSummary(row({ net: 1234 }), st()).net, 1234);
  assert.equal(Live.liveSummary(row({}), st()).net, 0);
  assert.equal(Live.liveSummary(row({ machine_id: 3 }), st()).model, SPEC.MACHINES.find(m => m.id === 3).model);
});

test('差枚: 積み上げ・リプレイの無料ゲーム・spin で精算した前のベル・stop', () => {
  // 回した通り: −3、リプレイ当たり +0 払い出し（次は無料）
  let n = Live.spinNet(true, 999, 0, 0, 3);            // 打ち始め（前の 999 は捨てる）
  assert.equal(n, -3);
  n = Live.spinNet(false, n, 0, 0, 3); assert.equal(n, -6);
  n = Live.spinNet(false, n, 0, 0, 0); assert.equal(n, -6);       // リプレイの次の無料ゲーム（BET 0）
  n = Live.spinNet(false, n, 1, 0, 3); assert.equal(n, -8);       // 前のベルを外れ（1 枚）で精算しながら回す
  n = Live.applyNet(false, n, 8); assert.equal(n, 0);              // stop で正解 8 枚
  n = Live.spinNet(false, n, 0, 15, 3); assert.equal(n, 12);
});

test('差枚: 3 分を超えて空いたら 0 から（3 分以内は続き）', () => {
  // fresh_session = last_spin_at IS NULL OR last_spin_at <= now − 3 分（server/slot-routes.js の loadState）
  assert.equal(Live.SESSION_GAP_SEC, 180);
  assert.equal(Live.spinNet(false, -120, 0, 0, 3), -123);          // 2 分 59 秒後: 続き
  assert.equal(Live.spinNet(true, -120, 0, 0, 3), -3);             // 3 分超: 0 から
  assert.equal(Live.spinNet(true, -120, 8, 0, 3), -3);             // 前の回の残りのベルは前の回の分
});

test('差枚: エンジンで 3000G 回すと、差枚 = その間のメダルの増減（打ち始め直しの後も）', () => {
  const A = SPEC.MODELS.A;
  let s = E.initialState(), net = 0, medals = 0, sawFree = false, sawSettled = false, base = 0;
  for (let i = 0; i < 3000; i++) {
    const fresh = i === 0 || i === 1500;                 // 1500G 目で 3 分以上空いた想定
    if (fresh) base = medals;
    const lv = E.lever(A, 4, s, Math.random), r = lv.result;
    assert.equal(r.bet, E.betOf(s));
    if (r.bet === 0) sawFree = true;
    const sp = lv.settled ? lv.settled.payout : 0;
    if (sp && !fresh) sawSettled = true;
    net = Live.spinNet(fresh, net, sp, r.payout, r.bet);
    medals += (fresh ? 0 : sp) + r.payout - r.bet;      // 前の回のベルは前の回に入れる
    s = r.state;
    if (r.pendingStop && i % 3 !== 0) {                  // ときどき stop せずに次の spin で精算
      const so = E.settleStop(A, 4, s, i % 2 ? [0, 1, 2] : null, Math.random);
      net = Live.applyNet(false, net, so.payout); medals += so.payout; s = so.state;
    }
    if (i === 1499) assert.equal(net, medals - base);
  }
  assert.ok(sawFree && sawSettled);
  assert.equal(net, medals - base);
});

// ── 後告知（当たりを次のレバーまで隠す）の間は一覧も当たる前の見た目 ──
const S = require('../js/slot-scenario');
function resOf(lv, roll) {
  const r = lv.result;
  r.cue.annRoll = roll;
  return { koyaku: r.koyaku, payout: r.payout, bet: r.bet, freeNext: r.freeNext, pendingStop: r.pendingStop, navi: r.navi, cue: r.cue,
    events: r.events, state: E.publicState(r.state), settledPayout: lv.settled ? lv.settled.payout : null, settledEvents: lv.settled ? lv.settled.events : [] };
}
// AT が始まるゲーム（前兆の決着）まで回す。戻り値 = { before(public), lv }
function untilAtStart(seedState) {
  const A = SPEC.MODELS.A;
  let s = seedState || E.initialState();
  for (let i = 0; i < 400; i++) {
    const lv = E.lever(A, 6, s, Math.random, i === 0 ? 'at' : undefined);
    if (lv.result.events.some(e => e.type === 'at_start' && !e.freeze) && E.publicState(s).mode === 'normal') return { before: E.publicState(s), lv };
    s = lv.result.state;
    if (lv.result.pendingStop) s = E.settleStop(A, 6, s, [0, 1, 2], Math.random).state;
  }
  throw new Error('AT が始まらない');
}

test('後告知かどうかは cue.annRoll だけで決まる（シナリオの rng によらない・画面と同じ判定）', () => {
  const A = SPEC.MODELS.A;
  let s = E.initialState(), wins = 0;
  for (let i = 0; i < 1500; i++) {
    const before = E.publicState(s);
    const lv = E.lever(A, 6, s, Math.random, i % 40 === 0 ? 'at' : i % 97 === 0 ? 'cz' : undefined);
    const res = resOf(lv, Math.random());
    const ctx = S.context(res, before);
    const hide = rng => { const sc = S.build(ctx, rng); return sc.announce === 'nextLever' && sc.next.length > 0; };
    const h0 = hide(Math.random);
    for (let k = 0; k < 3; k++) assert.equal(hide(Math.random), h0);
    assert.equal(!!Live.heldAfterSpin(res, before, res.state), h0);
    if (S.winOf(res.cue, res.events)) wins++;
    s = lv.result.state;
    if (lv.result.pendingStop) s = E.settleStop(A, 6, s, [0, 1, 2], Math.random).state;
  }
  assert.ok(wins > 10);
});

test('後告知の間は当たる前の見た目（通常・ハマり+1・昼）、次の spin で本当の状態に。秘密は出ない', () => {
  const { before, lv } = untilAtStart();
  const battle = !!lv.result.cue.battle;
  // 0.5 → 後告知（stop3 35 / nextLever 50 / battle 15）。バトルの決着で勝ったときは annRoll によらず後告知
  const held = Live.heldAfterSpin(resOf(lv, 0.5), before, E.publicState(lv.result.state));
  assert.ok(held, '後告知になるはず');
  const o = Live.liveSummary(row({ live: held }), lv.result.state);
  assert.equal(o.status, 'normal');
  assert.equal(o.sinceHit, (before.sinceHit | 0) + 1);
  assert.equal(o.stage, 'day');
  noSecrets(o);
  // 次の spin（当たりを告知するレバー）で live は消える → 本当の状態
  const next = E.lever(SPEC.MODELS.A, 6, lv.result.state, Math.random);
  const held2 = Live.heldAfterSpin(resOf(next, 0.5), E.publicState(lv.result.state), E.publicState(next.result.state));
  assert.equal(held2, null);
  const o2 = Live.liveSummary(row({ live: held2 }), next.result.state);
  assert.ok(['at'].includes(o2.status), o2.status);
  noSecrets(o2);
  // 告知がその場（annRoll 0.1 → stop3）なら隠さない（バトルの決着の勝ちは除く）
  if (!battle) assert.equal(Live.heldAfterSpin(resOf(lv, 0.1), before, E.publicState(lv.result.state)), null);
});

test('live 列が壊れていても秘密は出ない', () => {
  const o = Live.liveSummary(row({ live: { mode: 'zencho', zencho: { dest: 'at', left: 3 }, cd: { n: 2 }, stage: 'zencho' } }), st());
  assert.equal(o.status, 'normal'); noSecrets(o);
  assert.equal(Live.liveSummary(row({ live: [1, 2] }), st({ mode: 'cz', cz: { left: 2 } })).status, 'cz');
});

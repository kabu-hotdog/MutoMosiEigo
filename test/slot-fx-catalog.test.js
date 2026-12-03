// 演出の確認ページ（slot-fx.html）の一覧（js/slot-fx-catalog.js）と台の部品
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../js/slot-scenario');
const C = require('../js/slot-fx-catalog');
const ROOT = path.join(__dirname, '..');

// js/slot-stage*.js に register されている step type（slot-stage.js は H.xxx = でも足す）
function registered() {
  const out = new Set();
  fs.readdirSync(path.join(ROOT, 'js')).filter(f => /^slot-stage.*\.js$/.test(f)).forEach(f => {
    const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    for (const m of src.matchAll(/register\('([A-Za-z0-9]+)'/g)) out.add(m[1]);
    if (f === 'slot-stage.js') for (const m of src.matchAll(/^ {2}H\.([A-Za-z0-9]+) = /gm)) out.add(m[1]);
  });
  return out;
}

test('一覧: シナリオが出せる演出はすべて名前・分類・見本つきで一覧にある', () => {
  const miss = S.TYPES.filter(t => !C.ENTRIES[t]);
  assert.deepEqual(miss, [], '一覧にない演出（js/slot-fx-catalog.js に E(...) を足す）: ' + miss.join(','));
  const cats = C.CATS.map(c => c[0]);
  for (const t of Object.keys(C.ENTRIES)) {
    const e = C.ENTRIES[t];
    assert.ok(e.name && typeof e.name === 'string', t);
    assert.ok(cats.includes(e.cat), t + ' cat ' + e.cat);
    assert.ok(['lever', 'stop1', 'stop2', 'stop3', 'after', 'next'].includes(e.at), t + ' at ' + e.at);
    assert.ok(Array.isArray(e.colors) && e.colors.every(c => Number.isInteger(c) && c >= 0 && c <= 5), t);
    assert.equal(typeof e.step, 'object');
    assert.equal(e.step.type, undefined);
  }
});

test('一覧: 一覧の演出はどれも画面に登録されている（古い名前が残っていない）・登録されている演出もすべて一覧にある', () => {
  const reg = registered();
  assert.deepEqual(Object.keys(C.ENTRIES).filter(t => !reg.has(t)), []);
  assert.deepEqual([...reg].filter(t => !C.ENTRIES[t]), []);
});

test('確認ページの台は slot.html の台と同じ部品（#cab の中身が同じ）・API を使わない', () => {
  const cab = file => {
    const s = fs.readFileSync(path.join(ROOT, file), 'utf8'), i = s.indexOf('<div class="cab" id="cab">');
    assert.ok(i >= 0, file);
    const j = s.indexOf('<p class="keys">', i);
    return s.slice(i, j).replace(/\s+/g, ' ').trim();
  };
  assert.equal(cab('slot-fx.html'), cab('slot.html'));
  const fx = fs.readFileSync(path.join(ROOT, 'js', 'slot-fx.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'slot-fx.html'), 'utf8');
  assert.ok(!/\/api\/|api\.js|supabase|app-shell\.js|fetch\(/.test(fx), 'ネットワークを使わない');
});

// ── 場面（X(...)）の辻褄: 確認ページの液晶・リール・構造の演出が、その演出の意味と合っている ──
const Reels = require('../js/slot-reels');
const SPEC = require('../js/slot-spec');
const TIMINGS = ['lever', 'stop1', 'stop2', 'stop3', 'after', 'next'];
const MODES = ['normal', 'cz', 'decide', 'at', 'challenge', 'hikimodoshi'];
const steps = c => TIMINGS.flatMap(t => ((c.seq || {})[t] || []).filter(x => x !== '$'));
const ofType = (c, type) => steps(c).filter(x => x.type === type);
const target = e => Object.assign({ type: e.type }, e.step);
// この演出も含めた counter の合計（tg = 'at' / 'decide'）
const counted = (e, tg) => steps(e.ctx).concat(e.type === 'counter' ? [target(e)] : []).filter(x => x.type === 'counter' && x.target === tg).reduce((a, x) => a + (x.add | 0), 0);
function checkState(t, s) {
  assert.ok(s && MODES.includes(s.mode), t + ' mode ' + (s && s.mode));
  if (s.mode === 'normal') { assert.ok(['day', 'evening', 'night', 'zencho'].includes(s.stage), t + ' stage'); assert.ok(Number.isInteger(s.sinceHit), t); }
  if (s.mode === 'cz') assert.ok(s.cz && s.cz.left >= 0, t);
  if (s.mode === 'decide') assert.ok(s.decide && s.decide.left >= 0 && s.decide.total >= 0, t);
  if (s.mode === 'at') assert.ok(s.atLeft >= 0, t);
  if (s.mode === 'challenge') assert.ok(s.challenge && s.challenge.left >= 0 && s.challenge.got >= 0, t);
  if (s.mode === 'hikimodoshi') assert.ok(s.hiki && s.hiki.left >= 0, t);
}

test('場面: どの演出にも場面があり、液晶・リール・並びの形が正しい（"$" はこの演出の位置で 1 つだけ）', () => {
  const reg = registered();
  for (const t of Object.keys(C.ENTRIES)) {
    const e = C.ENTRIES[t], c = e.ctx;
    assert.ok(c && typeof c === 'object', t + ' に X(...) がない');
    checkState(t, c.state); checkState(t, c.after);
    Object.keys(c.seq).forEach(k => assert.ok(TIMINGS.includes(k), t + ' seq ' + k));
    const marks = TIMINGS.filter(k => (c.seq[k] || []).includes('$'));
    assert.deepEqual(marks, [e.at], t + ' の "$" はタイミング ' + e.at + ' に 1 つ');
    assert.equal(TIMINGS.reduce((a, k) => a + (c.seq[k] || []).filter(x => x === '$').length, 0), 1, t);
    steps(c).forEach(x => assert.ok(reg.has(x.type), t + ' の並びに登録されていない演出 ' + x.type));
    if (c.cue) assert.ok(c.cue.battle >= 1 && c.cue.enemy >= 1 && c.cue.enemy <= 3, t + ' cue');
    if (c.next) { assert.equal(e.at, 'next', t); continue; }
    const r = c.reels;
    assert.ok(r && ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss'].includes(r.koyaku), t + ' koyaku');
    assert.ok(r.sevens == null || (Number.isInteger(r.sevens) && r.sevens >= 0 && r.sevens <= 3), t + ' sevens');
    for (const o of [r.navi, r.order]) if (o) assert.deepEqual(o.slice().sort(), [0, 1, 2], t + ' 押し順');
    // 停止形が作れる（7 の数・7-7-7・リーチ目も）
    const st = Reels.stopsFor(r.koyaku, Math.random, { sevens: r.sevens | 0, sevenLine: !!r.sevenLine });
    if (r.sevenLine) assert.ok(Reels.visibleLines(st).some(l => l.join() === '7,7,7'), t + ' 7-7-7');
    if (r.reach) assert.ok(Reels.reachStops(r.koyaku, Math.random), t + ' リーチ目');
    if (r.payout) assert.ok(r.payout === SPEC.PAYOUT[r.koyaku] || (r.koyaku === 'miss' && r.payout === SPEC.PAYOUT.bellMiss), t + ' payout ' + r.payout);
    if (r.navi) assert.ok(r.koyaku === 'bell' || r.koyaku === 'miss', t + ' ナビは押し順ベル');
    // 後告知（hidden）: 当たる前の見た目 = 1G 進んだ昼ステージ
    if (c.hidden && c.state.mode === 'normal') assert.deepEqual(c.after, { mode: 'normal', stage: 'day', sinceHit: c.state.sinceHit + 1 }, t);
  }
});

test('場面: カウンター・帯・メーター・ナビの数字が液晶の前後と合う', () => {
  for (const t of Object.keys(C.ENTRIES)) {
    const e = C.ENTRIES[t], c = e.ctx, s = c.state, a = c.after;
    if (c.next || c.hidden) continue;
    // AT の残りG・決定フェーズの合計G = 前 + カウンター
    if (s.mode === 'at' && a.mode === 'at') assert.equal(a.atLeft, s.atLeft + counted(e, 'at'), t + ' AT 残りG');
    if (s.mode === 'decide' && a.mode === 'decide') assert.equal(a.decide.total, s.decide.total + counted(e, 'decide'), t + ' 決定フェーズの合計');
    if (s.mode === 'decide' && a.mode === 'at') assert.equal(a.atLeft, s.decide.total + counted(e, 'decide'), t + ' AT の G 数 = 決定フェーズの合計');
    // 継続チャレンジ: AT・CZ と同じ数え方。ゲーム中はこのゲームを含めた残り（レバーのカウンター = 前の残り）、全停止後に 1G 減らす
    if (s.mode === 'challenge') {
      const ct = ofType(c, 'counter').filter(x => x.target === 'challenge');
      assert.equal(ct.length, 2, t + ' 継続チャレンジの残りG カウンター（レバー・全停止後）');
      assert.equal(ct[0].gamesLeft, s.challenge.left, t + ' ゲーム中の残りG');
      assert.equal(ct[0].got, s.challenge.got, t);
      assert.equal(ct[1].gamesLeft, Math.max(0, s.challenge.left - 1), t + ' 全停止後の残りG');
      assert.equal((c.seq.after || []).filter(x => x !== '$')[0], ct[1], t + ' 全停止後の最初に減らす');
      // 7 の飛翔 → メーター = 回した後の 7 の数（7 で満タン）
      ofType(c, 'sevenFly').concat(t === 'sevenFly' ? [target(e)] : []).forEach(f => {
        assert.equal(f.got, Math.min(7, s.challenge.got + f.count), t + ' 7 の飛翔の got');
        if (a.mode === 'challenge' && a.challenge.got >= s.challenge.got) assert.equal(f.got, Math.min(7, a.challenge.got), t + ' メーター');
        assert.ok(f.count <= (c.reels.sevens | 0) + (f.hidden ? 1 : 0), t + ' 飛ぶ 7 はリールに見えている 7');
      });
    }
    if (s.mode === 'cz') ofType(c, 'czBand').concat(t === 'czBand' ? [target(e)] : []).forEach(b => assert.equal(b.left, s.cz.left - 1, t));
    if (s.mode === 'hikimodoshi') ofType(c, 'hikiBand').concat(t === 'hikiBand' ? [target(e)] : []).forEach(b => { assert.equal(b.left, s.hiki.left - 1, t); assert.equal(b.last, b.left === 0, t); });
    // ナビの ①②③ = リールを止める順
    ofType(c, 'navi').concat(['navi', 'surpriseNavi'].includes(t) ? [target(e)] : []).forEach(n => assert.deepEqual(n.order, c.reels.navi, t + ' ナビ'));
    // バトルの画面（HP バー）のゲームは液晶も VS
    if (ofType(c, 'battle').concat(t === 'battle' ? [target(e)] : []).some(b => b.phase !== 'finish')) assert.ok(c.cue && c.cue.battle, t + ' バトルの液晶');
  }
});

test('場面: その演出の意味どおりの液晶・リール（ラスト1G・ゲームの終わり・7の雨・7-7-7・ENDING・極・KO など）', () => {
  const E = C.ENTRIES, ch = t => E[t].ctx.state.challenge;
  // ラスト1G: ゲーム中の液晶は 残り 1G、全停止後に 0G
  assert.equal(ch('lastGame').left, 1);
  assert.equal(E.lastGame.step.need, 7 - ch('lastGame').got);
  assert.deepEqual(ofType(E.lastGame.ctx, 'counter').map(x => x.gamesLeft), [1, 0], 'ラスト1G の間は 残り 1G・全停止後に 0G');
  // 継続チャレンジの終わり（失敗・再チャレンジ・逆転 7-7-7）: 最後のゲーム = ゲーム中 残り 1G → 全停止後に 0G
  for (const t of ['fail', 'retry', 'reversal777']) {
    assert.equal(ch(t).left, 1, t);
    assert.deepEqual(ofType(E[t].ctx, 'counter').map(x => x.gamesLeft), [1, 0], t + ' 残り 1G → 0G');
  }
  assert.equal(E.fail.step.remain, 7 - Math.min(7, ch('fail').got + ofType(E.fail.ctx, 'sevenFly').reduce((a, f) => a + f.count, 0)), 'あと N 個');
  assert.notEqual(E.fail.ctx.after.mode, 'challenge', '失敗の後は継続チャレンジではない');
  assert.deepEqual([E.retry.ctx.after.mode, E.retry.ctx.after.challenge.got], ['challenge', 0], '再チャレンジはメーター 0 から');
  // 7の雨（レバー）: このゲームに 7 がたくさん来る
  assert.ok(E.sevenRain.ctx.reels.sevens >= 2, '7の雨 → リールに 7 が 2 個以上');
  assert.equal(E.sevenRain.ctx.after.challenge.got, ch('sevenRain').got + E.sevenRain.ctx.reels.sevens);
  // 7予告ルーレット: 予告した数 = リールの 7（「？」・矛盾の under 以外）
  const ru = E.sevenRoulette.step;
  if (!ru.mystery && ru.under == null) assert.equal(ru.count, E.sevenRoulette.ctx.reels.sevens);
  assert.equal(E.sevenHeart.step.n, 7 - ch('sevenHeart').got, 'メーターの鼓動 = あと N 個');
  assert.ok(ch('meterOverflow').got >= 5 && ch('meterOverflow').got < 7, '溢れたメーター = 5・6 個');
  assert.equal(E.remain.step.n, 7 - E.remain.ctx.after.challenge.got, 'あと N 個');
  assert.equal(E.remain.step.gamesLeft, E.remain.ctx.after.challenge.left);
  // 7 テンパイ・7 の飛翔・ボーナスの 7: リールに 7 が見える
  for (const t of ['sevenTenpai', 'sevenFly', 'bonusSeven']) assert.ok(E[t].ctx.reels.sevens >= 1, t);
  // 7-7-7（上乗せ・逆転）: リールが 7-7-7
  for (const t of ['sevenLineUwanose', 'reversal777']) assert.ok(E[t].ctx.reels.sevenLine, t);
  // 継続の確定（ボーナスタイム開始・極昇格の大演出）: メーター満タン → BONUS TIME
  for (const t of ['bonusStart', 'kiwamiGrand']) {
    assert.ok(ofType(E[t].ctx, 'sevenFly').some(f => f.got === 7), t + ' メーター満タン');
    assert.ok(E[t].ctx.after.challenge.bonus, t + ' ボーナスタイム');
  }
  assert.ok(ch('bonusSeven').bonus && ch('bonusEnd').bonus, 'ボーナスの 7・終了はボーナスタイム中');
  assert.equal(ch('bonusEnd').left, 1, 'ボーナスタイム終了は最後のゲーム');
  assert.equal(E.bonusEnd.ctx.after.decide.total, E.bonusEnd.step.games, 'ボーナスの G 数 = 次の決定フェーズ');
  // ENDING: 獲得が ENDING の枚数に届く
  assert.ok(E.ending.ctx.state.atGain < SPEC.MODELS.A.endingGain && E.ending.ctx.after.atGain >= SPEC.MODELS.A.endingGain && E.ending.ctx.after.endingShown, 'ENDING');
  // 極: 演出の後は極（フリーズ・極昇格・乱入の「極おめでとう」）
  for (const t of ['kiwamiGrand', 'kiwamiUp', 'freeze', 'intrude']) assert.ok(E[t].ctx.after.kiwami, t + ' → 極');
  // 当選の告知: 後は AT（決定フェーズ）・CZ（後告知は当たる前の見た目）
  for (const t of ['rainbow', 'freeze', 'premium', 'blackout', 'kyuin']) assert.ok(['decide', 'cz'].includes(E[t].ctx.after.mode) || E[t].ctx.hidden, t);
  assert.equal(E.decideTotal.ctx.after.atLeft, E.decideTotal.step.total, '決定フェーズの合計 = AT の G 数');
  assert.ok(E.extend.ctx.state.decide.left === 1 && E.extend.ctx.after.decide.left === E.extend.step.games, '延長: 最後のゲーム → +NG');
  assert.ok(E.challengeStart.ctx.after.mode === 'challenge' && E.challengeStart.ctx.after.challenge.got === 0, '継続チャレンジ開始');
  // バトルの勝利（「勝利！」）: その前に KO（敵の HP 0）
  const fin = ofType(E.telop.ctx, 'battle').filter(b => b.phase === 'finish')[0];
  assert.ok(fin && fin.result === 'win' && fin.to.enemy === 0, '勝利！ の前に KO');
  // リール: レア役の違和感 = その小役・リーチ目・REPLAY・ナビ
  assert.equal(E.rareSign.step.koyaku, E.rareSign.ctx.reels.koyaku);
  assert.ok(E.reachMe.ctx.reels.reach);
  assert.equal(E.replayPop.ctx.reels.koyaku, 'replay');
  assert.ok(E.navi.ctx.reels.navi && E.surpriseNavi.ctx.reels.navi && E.naviHidden.ctx.reels.koyaku === 'bell', 'ナビ');
  // ステージの移動: 液晶は移動先のステージ
  assert.equal(E.stageChange.ctx.state.stage, E.stageChange.step.to);
  // 一覧の「場面」と液晶が合う
  for (const t of Object.keys(E)) {
    const e = E[t], s = e.ctx.state, cue = e.ctx.cue || {};
    const sc = s.mode === 'normal' ? (cue.battle ? 'battle' : s.stage === 'zencho' ? 'zencho' : 'normal') : s.mode === 'at' && cue.promoBattle ? 'promo' : s.mode;
    if (!e.ctx.next) assert.equal(e.scene, sc, t + ' 場面');
  }
});

// 演出の確認ページ（slot-fx.html）の「場面」を本物のゲームから作る: node scripts/slot-fx-context.js（約 30 秒）
// エンジンとシナリオ（機種 A・設定 6・固定の乱数）を回し、各 step type が出たゲームのうち一覧のタイミング・場面・見本に近く、
// ほかの演出が少ないものを選んで、回す前の液晶・cue・リール（小役・7 の数・ナビ）・同じゲームの構造の演出（カウンター・ナビ・帯・
// バトル・7 の飛翔・上乗せ・同じ type）・回した後の液晶を記録し、js/slot-fx-catalog.js の E(...)（タイミング・場面・見本）と X(...) を書き換える。
// リールの止め方・後告知・リーチ目・7-7-7 の上乗せは js/slot.js（makeGame / useReach / pullLever）と同じ規則。ゲームの結果・確率は変えない（読むだけ）。
const path = require('path');
const R = path.join(__dirname, '..', 'js') + '/';
const S = require(R + 'slot-scenario'), Engine = require(R + 'slot-engine'), SPEC = require(R + 'slot-spec');
// 選ぶときの手本（タイミング・場面・見本）。ふつうは今の一覧。FX_REF = 別の一覧のファイル（前の版など）
const C = require(process.env.FX_REF ? path.resolve(process.env.FX_REF) : R + 'slot-fx-catalog');
function seeded(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const STRUCT = new Set(['battle', 'hp', 'counter', 'navi', 'naviHidden', 'czBand', 'hikiBand', 'sevenTenpai', 'sevenFly', 'bonusSeven', 'smallUp', 'uwanose', 'sevenLineUwanose']);
const T5 = ['lever', 'stop1', 'stop2', 'stop3', 'after'];

function trim(p) {
  const o = { mode: p.mode };
  if (p.mode === 'normal') { o.stage = p.stage || 'day'; o.sinceHit = p.sinceHit | 0; }
  else if (p.mode === 'cz') o.cz = { left: p.cz ? p.cz.left : 0 };
  else {
    o.atSets = p.atSets | 0;
    if (p.mode === 'decide') o.decide = { total: p.decide ? p.decide.total : 0, left: p.decide ? p.decide.left : 0 };
    if (p.mode === 'at') o.atLeft = p.atLeft | 0;
    if (p.mode === 'challenge') { o.challenge = { left: p.challenge.left, got: p.challenge.got }; if (p.challenge.bonus) o.challenge.bonus = true; }
    if (p.mode === 'hikimodoshi') o.hiki = { left: p.hiki ? p.hiki.left : 0 };
    if (p.mode !== 'challenge') o.atGain = p.atGain | 0;
    if (p.kiwami) o.kiwami = true;
    if (p.endingShown) o.endingShown = true;
  }
  return o;
}
function trimCue(c) {
  const o = {};
  if (c.battle) { o.battle = c.battle; o.enemy = c.enemy | 0 || 2; }
  if (c.promoBattle) o.promoBattle = true;
  return o;
}
function sceneOf(before, cue) {
  if (before.mode === 'normal') return cue.battle ? 'battle' : (before.stage === 'zencho' || cue.stage === 'zencho') ? 'zencho' : 'normal';
  if (before.mode === 'at' && cue.promoBattle) return 'promo';
  return before.mode;
}
const best = {};
function consider(type, cand) { const b = best[type]; if (!b || cand.score > b.score) best[type] = cand; }

function record(r, before, sc, settle, order) {
  const cue = r.cue || {};
  const bell = !!r.pendingStop && !cue.sevenLine;
  let koyaku = r.pendingStop ? 'miss' : r.koyaku, payout = r.payout | 0;
  if (bell) { koyaku = settle.correct ? 'bell' : 'miss'; payout = settle.payout | 0; }
  else if (r.pendingStop) payout = settle.payout | 0;
  let sevens = Math.max(0, (cue.sevens | 0) - (sc.hiddenSeven && !cue.sevenLine ? 1 : 0));
  let sevenLine = !!cue.sevenLine, reach = false;
  // slot.js useReach と同じ
  if (sc.sevenLine && !bell && !r.pendingStop && r.koyaku === 'miss') { sevens = 3; sevenLine = true; }
  else if (sc.sevenLine) sc.stop3 = sc.stop3.filter(x => x.type !== 'sevenLineUwanose');
  if (sc.reach && !bell && !r.pendingStop && !cue.sevenLine && !(cue.sevens | 0)) reach = true;
  if (!reach) sc.stop3 = sc.stop3.filter(x => x.type !== 'reachMe');
  const mergeOk = !r.pendingStop && !r.navi && r.koyaku !== 'bell';
  if (!mergeOk) sc.lever = sc.lever.filter(x => x.type !== 'stopMerge' && x.type !== 'spinButtons');
  const during = Object.assign({}, before, { stage: cue.battle ? (before.stage || cue.stage) : (cue.stage || before.stage) });
  const after = settle ? settle.state : r.state;
  const hide = sc.announce === 'nextLever' && sc.next.length > 0;
  const pubAfter = Engine.publicState(after);
  const shownAfter = hide ? (before.mode === 'normal' ? Object.assign({}, before, { stage: 'day', sinceHit: (before.sinceHit | 0) + 1 }) : pubAfter) : pubAfter;
  const endCue = !(cue.battleFinal || (!cue.battleTurn && cue.battle === 4) || hide);
  const reels = { koyaku };
  if (sevens) reels.sevens = sevens;
  if (sevenLine) reels.sevenLine = true;
  if (reach) reels.reach = true;
  if (r.navi) reels.navi = r.navi.slice();
  if (order && !r.navi) reels.order = order.slice();
  if (payout && koyaku !== 'replay') reels.payout = payout;
  if (sc.silent && sc.silent.length) reels.silent = sc.silent.slice();
  const scene = sceneOf(during, cue);   // 確認ページが見せる液晶（レバーの時点）の場面
  const all = [];
  T5.forEach(t => sc[t].forEach(s => all.push([t, s])));
  sc.next.forEach(s => all.push(['next', s]));
  const seenType = {};
  all.forEach(([t, s]) => {
    const e = C.ENTRIES[s.type]; if (!e) return;
    const key = s.type + '|' + t; if (seenType[key]) return; seenType[key] = 1;
    let noise = 0;
    T5.forEach(tt => sc[tt].forEach(o => { if (o !== s && !STRUCT.has(o.type) && o.type !== s.type) noise++; }));
    // 説明のないカウンターの跳ね（上乗せを見せずに数字が増える）
    T5.forEach(tt => sc[tt].forEach(o => {
      if (o.type === 'counter' && o.target === 'at' && (o.add | 0) !== -1 && s.type !== 'uwanose') noise += 3;
      if (o.type === 'counter' && o.target === 'decide' && (o.add | 0) > 8 && ['uwanose', 'sevenLineUwanose', 'decideTotal', 'extend'].indexOf(s.type) < 0) noise += 3;
    }));
    let score = 0;
    const wantAt = s.type === 'leverSound' ? 'next' : e.at;
    if (t === wantAt) score += 1000; else if (t === 'next') score -= 800;
    if (scene === e.scene) score += 500;
    const cs = e.step || {};
    // 見本（色・確定かどうか）が同じものを一番に（確定の見本がガセの見本に替わらないように）
    if (cs.color != null && s.color === cs.color) score += 600;
    if (cs.announce && s.announce) score += 600;
    if (cs.text != null && s.text === cs.text) score += 100;
    if (cs.kind != null && s.kind === cs.kind) score += 60;
    if (cs.phase != null && s.phase === cs.phase) score += 120;
    if (s.type === 'sevenRain' && t === 'lever') score += sevens * 300;
    if (s.type === 'sevenTenpai' || s.type === 'sevenGlint') score += sevens * 150;
    if (s.type === 'symGold') score += sevens * 50 + (koyaku === 'bell' ? 100 : 0);
    if (s.type === 'battle' && s.phase === 'start') score += 300;
    if (s.type === 'hp' && s.kind === 'crit') score += 50;
    if (s.type === 'lastGame' && s.reversal === false) score += 50;
    score -= noise * 12;
    if (SEED === 15 && s.type !== 'ending') score -= 600;
    if (before.endingShown || (before.atGain | 0) > 2000) score -= 150;
    if ((before.atSets | 0) > 5) score -= 60;
    if (before.challenge && before.challenge.bonus && !/^bonus/.test(s.type)) score -= 100;
    score += (s.color | 0) * 5;
    const seq = {};
    const timings = t === 'next' ? ['next'] : T5;
    timings.forEach(tt => {
      const list = sc[tt].filter(o => o === s || ((STRUCT.has(o.type) || o.type === s.type) && !(t === 'next')));
      if (list.length) seq[tt] = list.map(o => o === s ? '$' : Object.assign({}, o));
    });
    // ラスト1G: 「ラスト1G」は残り 1G の液晶の上で見せ、その後に 0G へ（ユーザーの要望）
    if (s.type === 'lastGame' && seq.lever) {
      const i = seq.lever.indexOf('$'), ci = seq.lever.findIndex(o => o !== '$' && o.type === 'counter');
      if (ci >= 0 && ci < i) { const c = seq.lever.splice(ci, 1)[0]; seq.lever.splice(seq.lever.indexOf('$') + 1, 0, c); }
    }
    const step = Object.assign({}, s); delete step.type; delete step.block;
    let ctx;
    if (t === 'next') {
      // 後告知: 前のゲームは外れに見えた液晶（shownAfter）のまま、次のレバーで告知 → 本当の液晶
      ctx = { state: trim(shownAfter), next: true, seq: { next: ['$'] }, after: trim(pubAfter) };
    } else {
      ctx = { state: trim(during), reels, seq, after: trim(shownAfter) };
      const tc = trimCue(cue); if (Object.keys(tc).length) ctx.cue = tc;
      if (endCue && Object.keys(tc).length) ctx.endCue = true;
      if (hide) ctx.hidden = true;
    }
    consider(s.type, { score, at: t, scene, step, ctx, noise });
    // 極 昇格（短い）: シナリオは出さない（大演出 kiwamiGrand を使う）。AT 本編のチャンス目の昇格と同じ場面で見せる
    if (s.type === 'kiwamiGrand' && s.reason === 'battle' && t === 'after' && before.mode === 'at') {
      const c2 = JSON.parse(JSON.stringify(ctx));
      consider('kiwamiUp', { score: 1500 - noise * 12, at: 'after', scene, step: { text: '極 昇格！', sound: 'kiwami_up', announce: true }, ctx: c2, noise });
    }
  });
  // REPLAY の表示: 通常時のリプレイ（演出なし）。line は確認ページがリールから決める
  if (r.koyaku === 'replay' && before.mode === 'normal' && !cue.battle && all.length === 0) {
    consider('replayPop', { score: 1500 + (before.stage === 'day' ? 10 : 0), at: 'after', scene, step: {},
      ctx: { state: trim(during), reels, seq: { after: ['$'] }, after: trim(shownAfter) }, noise: 0 });
  }
}

const model = SPEC.MODELS.A;
let SEED = 0;
let total = 0;
for (const seed of [11, 12, 13, 14, 15]) {
  SEED = seed;
  const rng = seeded(seed), fx = seeded(seed + 100), srng = seeded(seed + 200), orng = seeded(seed + 300);
  let st = Engine.initialState(), decideN = 0;
  for (let i = 0; i < 160000; i++) {
    // seed 15: ENDING（AT の獲得 2400 枚）は 64 万ゲームでも届かないので、AT 本編でときどき獲得を ENDING の手前にする
    if (seed === 15 && st.mode === 'at' && !st.endingShown && st.atGain < model.endingGain - 100 && rng() < 0.01) { st = JSON.parse(JSON.stringify(st)); st.atGain = model.endingGain - 6; }
    const before = Engine.publicState(st);
    let force = i % 2500 === 5 ? 'zencho_at' : i % 2500 === 1250 ? 'at' : i % 9000 === 600 ? 'kiwami' : null;
    if (st.mode === 'decide' && !force) { decideN++; if (decideN % 40 === 0) force = ['reversal', 'extend', 'retry', 'hiki'][(decideN / 40) % 4]; }
    const r = Engine.spin(model, 6, st, rng, force, fx);
    const sc = S.build(S.context(r, before), srng);
    let settle = null, order = null;
    if (r.pendingStop) { order = r.navi || ORDERS[Math.floor(orng() * 6)]; settle = Engine.settleStop(model, 6, r.state, order, orng); }
    record(r, before, sc, settle, order);
    st = settle ? settle.state : r.state;
    total++;
  }
}
const O = {};
Object.keys(best).sort().forEach(k => { O[k] = best[k]; });
const miss = Object.keys(C.ENTRIES).filter(t => !O[t]);
if (miss.length) throw new Error('場面が見つからない演出: ' + miss.join(' ') + '（ゲーム数や force を増やすか、X(...) を手で書く）');
console.log(total, 'ゲーム', Object.keys(O).length, '種類');
Object.keys(O).forEach(k => { const b = O[k], e = C.ENTRIES[k]; if (b.at !== e.at || b.scene !== e.scene) console.log('タイミング・場面が変わる:', k, e.at, e.scene, '→', b.at, b.scene); });

// ── js/slot-fx-catalog.js に書き込む ──
const fs = require('fs');
const P = path.join(R, 'slot-fx-catalog.js');
let src = fs.readFileSync(P, 'utf8');
const J = x => JSON.stringify(x, (k, v) => (k === 'block' && v === false ? undefined : v));
const seen = {};
src = src.replace(/^  E\("([A-Za-z0-9]+)", ("[^"]*"), ("[^"]*"), "([a-z0-9]+)", "([a-z]+)", (\[[^\]]*\]), (\{.*\})\);$/gm, (m, type, name, cat, at, scene, colors, step) => {
  const o = O[type]; if (!o) throw new Error('場面がない ' + type);
  seen[type] = 1;
  return '  E(' + JSON.stringify(type) + ', ' + name + ', ' + cat + ', ' + JSON.stringify(o.at) + ', ' + JSON.stringify(o.scene) + ', ' + colors + ', ' + J(o.step) + ');';
});
const noE = Object.keys(O).filter(t => !seen[t]);
if (noE.length) throw new Error('一覧に E(...) がない: ' + noE.join(','));
// X(...) は return の前にまとめて入れる（前回の分は消して作り直す）
const lines = Object.keys(O).sort().map(t => '  X(' + JSON.stringify(t) + ', ' + J(O[t].ctx) + ');');
const MARK = '  return { CATS: CATS, ENTRIES: ENTRIES };';
if (src.indexOf('// ── 場面（同じゲームの液晶・リール・構造の演出）──') >= 0) src = src.replace(/  \/\/ ── 場面（同じゲームの液晶・リール・構造の演出）──[\s\S]*?(?=  return \{ CATS)/, '');
src = src.replace(MARK, '  // ── 場面（同じゲームの液晶・リール・構造の演出）── 自動生成（本物のエンジン・シナリオを回して、その演出が出たゲームを記録）\n' + lines.join('\n') + '\n' + MARK);
fs.writeFileSync(P, src);
console.log('書き込みました:', P);

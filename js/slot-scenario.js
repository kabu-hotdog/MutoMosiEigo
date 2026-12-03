// 演出シナリオ（純粋関数・UMD・DOM なし）。見た目だけを組み立て、ゲームの結果には影響しない。
// エンジンが結果を知った上で引いた熱さ（cue.heat 0〜5）と、画面に返る情報（cue / events / 回す前の public state）から、
// 1ゲームの「タイミングごとの演出ステップの並び」を作る。描画は js/slot-stage.js、音は js/slot-audio.js（step.sound）。
//
// 色（熱さ）: 0 白(なし) < 1 青 < 2 緑 < 3 赤 < 4 金 < 5 虹。虹は確定。
// タイミング: lever / stop1 / stop2 / stop3 / after（全停止後）。next = 次ゲームのレバーで再生する分（後告知）。
//
// build(ctx, rng) → { lever, stop1, stop2, stop3, after, next, announce, theme, timing }
//   HP バトルの展開はサーバーの cue.battleTurn をそのまま見せる（画面は HP を覚えない）
//   announce: 'stop3'（第3停止〜全停止後に告知）| 'nextLever'（次ゲームのレバーで告知。steps は next）| 'battle'（バトルの決着で告知）| null
//   theme: 'kiwami' | 'cz' | 'zencho' | null（液晶の配色のヒント）
// ctx: { mode, stage, heat, enemy, bg, push, koyaku, cue, events, navi, kiwami, win, challenge, cz }
//   mode = 回す前の public mode（前兆は 'normal' に見える）。stage = 回す前のステージ。
//   challenge / cz = 回す前の public state の { left, got } / { left }（あれば「あと○個」「ラスト1G」「残りG」に使う）。
//   heat / enemy / bg / push は省略すると cue から読む。win は省略すると winOf(cue, events)。
//   context(res, before) で spin の応答と回す前の public state から ctx を作れる。
//
// 守ること（test/slot-scenario.test.js）:
//   - 確定系（rainbow / blackout / freeze / kyuin / revive / reversal777）は win のときだけ。
//   - announce: true の付かないステップの color は heat を超えない（告知と上乗せの結果表示だけが例外）。
//   - 頻度: 通常時 約35%・heat 0 の外れ 25〜35%・前兆中 約70%・AT/CZ 中は毎ゲーム何か出る。
//   - 停止を妨げない: 各ステップに block（真偽）。lever / stop1〜3 で block: true は reelDelay・reelHold・freeze・cutin だけ。
//     ほかは停止と並行して再生する。after / next は順番に見せる（block: true。counter・leverSound だけ false）。
//     PUSH は全停止後（after）だけ。決着の PUSH（前兆の決着・CZ/継続チャレンジの最終ゲーム・decisive: true）は色が赤以上のときだけ、
//     発展の PUSH は頂点が金以上のときに 30%。色 = 熱さ。
//   - 停止ごとの発展（カットイン 1→2→3・ステップアップ・消灯・止まらない）は頂点が赤以上だけ（通常時 約5〜6%）。
//     緑以下はレバーで軽いもの（telop / serif / flash）を1つだけ。reelDelay は赤以上・reelHold は金以上。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./slot-scenario-fx4'), require('./slot-scenario-battle'), require('./slot-scenario-fx5'), require('./slot-scenario-fx6'), require('./slot-scenario-fx7'));
  else root.SlotScenario = factory(root.SlotScenarioFx4, root.SlotScenarioBattle, root.SlotScenarioFx5, root.SlotScenarioFx6, root.SlotScenarioFx7);
})(typeof self !== 'undefined' ? self : this, function (FX4, BX, FX5, FX6, FX7) {
  var TIMINGS = ['lever', 'stop1', 'stop2', 'stop3', 'after'];
  var CHAIN_T = ['lever', 'stop1', 'stop2', 'stop3'];
  var RARE = ['cherry', 'watermelon', 'chance'];
  var COLOR_NAMES = ['white', 'blue', 'green', 'red', 'gold', 'rainbow'];
  // 確定系（win のときだけ）
  var CONFIRM = ['rainbow', 'blackout', 'freeze', 'kyuin', 'revive', 'reversal777', 'retry', 'reachMe', 'premium'];
  // ステップの種類（slot-stage.js はこれを全部描けること）
  var TYPES = [
    // 予告・発展
    'telop', 'serif', 'cutin', 'stepup', 'flash', 'tint', 'leverSound', 'reelDelay', 'reelDark', 'reelHold',
    'push', 'battle', 'hp', 'rareSign', 'zenchoAura',
    // 告知（確定）
    'revive', 'blackout', 'rainbow', 'kyuin', 'freeze',
    // AT・決定フェーズ・継続チャレンジ・CZ
    'navi', 'orb', 'uwanose', 'counter', 'decideTotal', 'kiwamiUp', 'kiwamiGrand', 'challengeStart', 'sevenFly', 'remain',
    'lastGame', 'reversal777', 'fail', 'czBand', 'czPush', 'ending',
    // 継続チャレンジの 7 の演出
    'sevenRoulette', 'sevenTenpai', 'sevenHeart', 'sevenRain',
    // ステージの切り替え
    'stageChange',
    // 引き戻しゾーン・再チャレンジ・決定フェーズ延長
    'hikiBand', 'retry', 'extend',
    // 第3弾: ボタン色変化・図柄変化・リーチ目・乱入・プレミア
    'btnTint', 'symGold', 'reachMe', 'intrude', 'premium',
    // 継続後のボーナスタイム
    'bonusStart', 'bonusSeven', 'bonusEnd',
    // 上乗せを 7-7-7 で見せる
    'sevenLineUwanose',
    // 違和感・矛盾の演出（仕様 7）
    'telopGlitch', 'silentStop', 'lampDark', 'lampOnly', 'meterOverflow', 'naviHidden',
    // 決定フェーズの毎ゲームの小さな上乗せ
    'smallUp',
    // 通常時・前兆のサプライズナビ
    'surpriseNavi'
  ].concat(FX4 ? FX4.TYPES : [], FX5 ? FX5.TYPES : [], FX6 ? FX6.TYPES : [], FX7 ? FX7.TYPES : []);   // 仕様 8・9 の追加演出（js/slot-scenario-fx4.js）・仕様 11〜13（js/slot-scenario-fx5.js）
  if (FX4) CONFIRM = CONFIRM.concat(FX4.CONFIRM);
  if (FX5) CONFIRM = CONFIRM.concat(FX5.CONFIRM);
  if (FX6) CONFIRM = CONFIRM.concat(FX6.CONFIRM);   // 仕様 §15（js/slot-scenario-fx6.js）
  if (FX7) CONFIRM = CONFIRM.concat(FX7.CONFIRM);   // 仕様 §16（js/slot-scenario-fx7.js）

  // 演出の出る確率（熱さごと・場面ごと）。熱さが高いほど出やすい。
  var RATE = {
    normal:    [0.26, 0.3, 0.6, 1, 1, 1],
    zencho:    [0.57, 0.75, 0.9, 1, 1, 1],
    cz:        [0.55, 0.75, 0.92, 1, 1, 1],
    hikimodoshi: [0.5, 0.75, 0.92, 1, 1, 1],    // 引き戻しゾーン（抽選ゾーンなので予告あり）
    at:        [0.6, 0.8, 1, 1, 1, 1]           // AT 本編・継続チャレンジ: 上乗せ・昇格のあるゲームだけ（atTeaser）
  };
  var TELOP = ['？', '？？', 'チャンス！', '大チャンス！！', '激アツ！！', '激アツ！！'];  // 5 は告知前は行き先を書かない（telopText）
  var SERIF = [['ん？', 'なにか来る…？', '気のせい？'], ['来るかも？', 'ちょっと期待'], ['いけそう！', 'チャンスだよ！'],
               ['これは来る！！', 'アツいぞ！！'], ['激アツ！！', '絶対来る！！！'], ['おめでとう！！']];

  // ── 小道具 ──────────────────────────────────────────────
  function pickW(rows, rng) {           // rows = [[value, weight], ...]
    var t = 0, i;
    for (i = 0; i < rows.length; i++) t += rows[i][1];
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1] && rows[i][1] > 0) return rows[i][0]; r -= rows[i][1]; }
    for (i = rows.length - 1; i >= 0; i--) if (rows[i][1] > 0) return rows[i][0];
    return rows[0][0];
  }
  function one(arr, rng) { return arr[Math.floor(rng() * arr.length) % arr.length]; }
  function clampHeat(h) { h = Math.floor(Number(h)); return isFinite(h) ? Math.max(0, Math.min(5, h)) : 0; }
  function findEv(events, type) { for (var i = 0; i < events.length; i++) if (events[i] && events[i].type === type) return events[i]; return null; }
  function allEv(events, type) { return events.filter(function (e) { return e && e.type === type; }); }

  // このゲームで告知すべき当選があるか
  function winOf(cue, events) {
    cue = cue || {}; events = events || [];
    if (['at', 'cz', 'cz_win', 'continue', 'hiki_win', 'retry'].indexOf(cue.reveal) >= 0) return true;
    return !!(findEv(events, 'at_start') || findEv(events, 'continue') || findEv(events, 'cz_start') ||
              findEv(events, 'hiki_win') || findEv(events, 'challenge_retry'));
  }

  // spin の応答（res）と回す前の public state（before）から ctx を作る
  function context(res, before) {
    res = res || {}; before = before || {};
    var cue = res.cue || {};
    return {
      mode: before.mode || 'normal', stage: before.stage || 'day',
      heat: cue.heat, enemy: cue.enemy, bg: cue.bg, push: cue.push,
      koyaku: res.koyaku, cue: cue, events: res.events || [], navi: res.navi || null,
      kiwami: !!before.kiwami, challenge: before.challenge || null, cz: before.cz || null, hiki: before.hiki || null
    };
  }

  // 上乗せの大きさ → 見せ方（size・色・揺れ）。極なら色は金以上
  function uwanoseLook(g, kiwami) {
    var s = g >= 300 ? ['max', 5, true] : g >= 100 ? ['xl', 5, true] : g >= 50 ? ['l', 4, true]
          : g >= 30 ? ['m', 3, false] : g >= 20 ? ['s', 1, false] : ['xs', 0, false];
    return { size: s[0], color: kiwami ? Math.max(4, s[1]) : s[1], shake: s[2] || (kiwami && g >= 30) };
  }

  // ── シナリオの入れ物 ───────────────────────────────────
  function Out() {
    this.lever = []; this.stop1 = []; this.stop2 = []; this.stop3 = []; this.after = []; this.next = [];
    this.announce = null; this.theme = null;
    this.reach = false;   // リーチ目（確定目）の停止形にする（画面が Reels.reachStops で選ぶ）
    this.premium = false; // プレミア演出あり
    this.silent = [];       // 無音で止めるリール（1〜3 番目の停止）
    this.hiddenSeven = false; // 見えない 7（リールの 7 を 1 個減らして止める）
    this.sevenLine = false; // 上乗せを 7-7-7 で見せる（画面が stopsFor('miss', { sevenLine }) で止める）
    this.timing = null;   // 告知のタイミングの抽選結果（stop3 / nextLever / battle）。announce は実際に告知を見せる所
  }
  function add(out, timing, step) { out[timing].push(step); return step; }

  // ── 発展する予告（チェーン）─────────────────────────────
  // H = 熱さ（色の上限）。opts: { rate, win, push, battle, enemy, t5 }。戻り値 = 到達した色（出なければ -1）
  // 停止ボタンを妨げないため:
  //   - 弱い予告（頂点が緑以下）はレバーで軽いものを1つだけ（telop / serif / flash）。停止ごとには出さない。
  //   - 停止ごとの発展（カットイン 1→2→3・ステップアップ・消灯・止まらない）は頂点が赤以上のときだけ。
  //   - リールを待たせるもの（reelDelay・reelHold）も赤以上だけ（reelHold は金以上）。
  function chain(out, H, opts, rng) {
    if (rng() >= opts.rate[H]) return -1;
    // カットインの流れ（通常時・前兆・CZ だけ）。カットインは停止ごとの発展には使わない
    if (opts.cutins && !opts.battle && rng() < Math.min(1, CUTIN_P[H] * (H >= 5 ? 1 : flavorOf(opts).cut))) return cutinChain(out, H, opts, rng);
    // 頂点の色: 基本は H。途中止まり（金以上 → 1段下。当たりのときは少なめ）。赤の発展が途中で止まるガセは pattern で作る
    var peak = H;
    if (H >= 4 && rng() < (opts.win ? 0.12 : 0.3)) peak = H - 1;
    if (opts.battle) return battleChain(out, peak, opts, rng);
    if (peak <= 2) return lightLever(out, peak, opts, rng);

    // 発展の形: steady（少しずつ）/ late（後半発展）/ early（いきなり上がって保つ）/ stall（上がりきらずに止まる）
    var pattern = pickW([['steady', 40], ['late', 30], ['early', 15], ['stall', 15]], rng);
    var T = CHAIN_T, n = T.length, c = [], i;
    var top = pattern === 'stall' ? Math.max(1, peak - 1 - (rng() < 0.3 ? 1 : 0)) : peak;   // stall は色が上がりきらない
    c[0] = pickW([[0, 30], [1, 70]], rng);
    if (pattern === 'early') c[0] = Math.max(c[0], top - 1);
    if (c[0] > top) c[0] = top;
    for (i = 1; i < n; i++) {
      var rest = top - c[i - 1], slots = n - i, inc;
      if (i === n - 1) inc = rest;                                    // 最後で頂点へ
      else if (pattern === 'late') inc = rng() < 0.2 ? Math.min(1, rest) : 0;
      else if (pattern === 'early') inc = i === 1 ? rest : 0;
      else inc = Math.floor(rest / slots) + (rng() < (rest % slots) / slots ? 1 : 0);
      c[i] = c[i - 1] + Math.max(0, Math.min(rest, inc));
    }
    var fl = flavorOf(opts);
    var family = pickW(fl.family, rng);
    var st = { cut: 0, lv: 0, k: 0 };
    leverExtras(out, peak, rng);
    for (i = 0; i < n; i++) {
      var up = i === 0 || c[i] > c[i - 1];
      var t = T[i];
      if (up) {
        if (i > 0 && rng() < 0.55) add(out, t, { type: 'flash', color: c[i], sound: 'gako' });       // 発展の瞬間
        add(out, t, mainStep(family, c[i], st, opts, rng));
        if (c[i] >= 2 && t !== 'lever' && rng() < fl.tint) add(out, t, { type: 'tint', color: c[i] });
      } else if (rng() < 0.45) {
        add(out, t, holdStep(c[i], opts, rng));                        // 色はそのまま（煽りを続ける）
      }
      if (t === 'stop1' && c[i] >= 3 && rng() < 0.25 * fl.reel) add(out, t, { type: 'reelDark', color: 3, sound: 'blackout' });
      if ((t === 'stop2' || t === 'stop3') && c[i] >= 4 && rng() < 0.2 * fl.reel) add(out, t, { type: 'reelHold', color: 4, ms: 1200, sound: 'freeze' });
    }
    // 全停止後の PUSH（色 = 熱さの約束）。当たりなら押した後に告知する。決着の PUSH（cue.push）があるゲームでは出さない
    // 金以上のときだけ、まれに（PUSH はアツいとき限定）
    if (opts.push && peak >= 4 && rng() < 0.3) add(out, 'after', pushStep(peak, rng));
    return peak;
  }

  // ── ステージごとの出やすい演出（色の上限は変えない）──
  //   昼 = テロップ・セリフ、夕方 = 色変化・ステップアップ、夜 = カットイン・リール演出、前兆ステージは夜と同じ傾向
  var FLAVOR = {
    day:     { light: [['telop', 55], ['serif', 35], ['flash', 10], ['tint', 0]], family: [['telop', 50], ['stepup', 25], ['mixed', 25]], tint: 0.2, reel: 0.7, cut: 0.8 },
    evening: { light: [['telop', 20], ['serif', 15], ['flash', 20], ['tint', 45]], family: [['stepup', 65], ['telop', 10], ['mixed', 25]], tint: 0.55, reel: 1.0, cut: 1.0 },
    night:   { light: [['telop', 30], ['serif', 25], ['flash', 45], ['tint', 0]], family: [['stepup', 40], ['telop', 30], ['mixed', 30]], tint: 0.3, reel: 2.2, cut: 1.5 }
  };
  FLAVOR.zencho = FLAVOR.night;
  function flavorOf(opts) { return FLAVOR[opts && opts.stage] || FLAVOR.day; }

  // ── カットイン（レバーで 1〜2 回・止められない。2 回なら最後の停止で 3 回目）──
  // 回数の割合（熱さごと）: 緑 1回85 / 2回止まり15、赤 40 / 45 / 3回15、金 10 / 30 / 60、虹は必ず 3 回（3 回目が虹）。青以下は出さない。
  // 2 回目は 1 回目より 1 色上。3 回目は金（虹の熱さなら虹）で、ライバル（他人のアバター）は 3 回目だけ。2 回で止まるのはガセ。
  // レバーのカットインは止められない（block）。3 回目は最後の停止（第3停止）でリールが止まる前に割り込む（block）。
  var CUTIN_P = [0, 0, 0.07, 0.38, 0.62, 1];   // 熱さごとに、カットインの流れになる割合（通常時の出現 約2〜4%）
  var CUTIN_N = { 2: [[1, 85], [2, 15], [3, 0]], 3: [[1, 40], [2, 45], [3, 15]], 4: [[1, 10], [2, 30], [3, 60]], 5: [[3, 1]] };
  function cutinChain(out, H, opts, rng) {
    var n = pickW(CUTIN_N[H], rng);
    // 夜（と前兆ステージ）はリール演出も付きやすい（赤以上で消灯、金以上で止まらない）
    var night = opts.stage === 'night' || opts.stage === 'zencho';
    if (night && H >= 3 && rng() < 0.35) add(out, 'stop1', { type: 'reelDark', color: 3, sound: 'blackout' });
    if (night && H >= 4 && rng() < 0.25) add(out, 'stop2', { type: 'reelHold', color: 4, ms: 1200, sound: 'freeze' });
    if (n === 1) {
      var c = Math.min(4, H === 2 ? 2 : Math.max(2, H - (rng() < 0.5 ? 1 : 0)));
      add(out, 'lever', { type: 'cutin', n: 1, color: c, rival: false, sound: 'cutin' });
      return c;
    }
    var c2 = Math.max(2, Math.min(H, 4) - (H >= 3 && H < 5 && rng() < 0.35 ? 1 : 0)), c1 = c2 - 1;
    add(out, 'lever', { type: 'cutin', n: 1, color: c1, rival: false, sound: 'cutin' });
    add(out, 'lever', { type: 'cutin', n: 2, color: c2, rival: false, sound: 'cutin' });
    if (n === 3) {
      var c3 = H >= 5 ? 5 : 4;
      add(out, 'stop3', { type: 'cutin', n: 3, color: c3, rival: rng() < 0.4, sound: 'cutin' });
      return c3;
    }
    return c2;
  }

  // 弱い予告（頂点 0〜2）: レバーで軽いものを1つだけ
  function lightLever(out, color, opts, rng) {
    var kind = pickW(flavorOf(opts).light.map(function (x) { return x[0] === 'tint' && color < 1 ? [x[0], 0] : x; }), rng);
    if (kind === 'tint') add(out, 'lever', { type: 'tint', color: color });
    else if (kind === 'telop') add(out, 'lever', { type: 'telop', color: color, text: telopText(color, opts), sound: 'telop' });
    else if (kind === 'serif') add(out, 'lever', { type: 'serif', color: color, text: serifText(color, opts, rng) });
    else add(out, 'lever', { type: 'flash', color: color });
    return color;
  }
  // 色 5（虹）の文字: 告知前は行き先を漏らさない（「激アツ！！」）。このゲームで告知するなら行き先の確定
  function telopText(c, opts) { return c >= 5 ? (opts.t5 || '激アツ！！') : TELOP[c]; }
  function serifText(c, opts, rng) { return c >= 5 ? (opts.t5 || '激アツ！！') : one(SERIF[c], rng); }

  // レバーの瞬間の追加演出（赤以上だけ）: 音の変化・遅れスタート（リールを待たせる）
  function leverExtras(out, peak, rng) {
    if (peak >= 3 && rng() < 0.35) {
      var silent = rng() < 0.4;
      add(out, 'lever', { type: 'leverSound', tone: silent ? 'silent' : 'high', color: silent ? 3 : 2, sound: silent ? null : 'lever_special' });
    }
    if (peak >= 3 && rng() < 0.25) add(out, 'lever', { type: 'reelDelay', color: 3, ms: 400 });
  }

  // 発展の本体（家族ごとに続きものにする: カットイン 1→2→3 回、ステップアップの段数）
  function mainStep(family, c, st, opts, rng) {
    var fam = family === 'mixed' ? ['telop', 'serif', 'stepup'][st.k++ % 3] : family;
    if (fam === 'stepup' && c >= 1) {
      var lv = [0, 2, 3, 4, 5, 5][c];
      if (c === 1) lv = Math.max(1, Math.min(2, st.lv + 1));
      lv = Math.max(lv, Math.min(5, st.lv + 1));
      if ([0, 1, 1, 2, 3, 4][lv] > c) lv = st.lv || 1;                 // 段の色が熱さを超えないように
      st.lv = lv;
      return { type: 'stepup', level: lv, color: [0, 1, 1, 2, 3, 4][lv], sound: 'stepup' };
    }
    if (fam === 'stepup') return { type: 'serif', color: c, text: serifText(c, opts, rng) };   // 白（0）はステップアップにしない
    if (fam === 'serif') return { type: 'serif', color: c, text: serifText(c, opts, rng) };
    return { type: 'telop', color: c, text: telopText(c, opts), sound: 'telop' };
  }
  function holdStep(c, opts, rng) {
    return pickW([[{ type: 'serif', color: c, text: serifText(c, opts, rng) }, 50], [{ type: 'flash', color: c }, 30],
                  [{ type: 'telop', color: c, text: telopText(c, opts), sound: 'telop' }, 20]], rng);
  }
  // decisive = 決着の PUSH（前兆の決着・CZ と継続チャレンジの最終ゲーム）
  // 決着の PUSH は色（= cue.push・熱さ）が赤以上のときだけ。緑以下は PUSH なしで結果を見せる
  function decisivePush(out, color, rng, type) {
    if (color >= 3) add(out, 'after', pushStep(color, rng, type, true));
  }
  function pushStep(color, rng, type, decisive) {
    return { type: type || 'push', kind: pickW([['press', 55], ['long', 25], ['mash', 20]], rng), color: color, sound: 'push_appear',
             decisive: !!decisive };
  }

  // 前兆バトル中のチャンス演出（敵との攻防。色 = 熱さ以下）
  // 停止ごとのチャンス演出は赤以上だけ。緑以下はレバーで1つだけ
  function battleChain(out, peak, opts, rng) {
    if (peak <= 2) {
      if (rng() < 0.5) add(out, 'lever', { type: 'battle', phase: 'chance', enemy: opts.enemy, color: peak, sound: 'battle_hit',
                                           move: pickW([['attack', 60], ['dodge', 40]], rng) });
      return peak;
    }
    var c = Math.min(peak, pickW([[0, 40], [1, 60]], rng));
    var T = ['stop1', 'stop2', 'stop3'];
    for (var i = 0; i < T.length; i++) {
      if (i === T.length - 1) c = peak;
      else if (c < peak && rng() < 0.5) c++;
      if (rng() < 0.75 || i === T.length - 1) {
        add(out, T[i], { type: 'battle', phase: 'chance', enemy: opts.enemy, color: c, sound: 'battle_hit',
                         move: pickW([['attack', 40], ['dodge', 25], ['counter', c >= 3 ? 20 : 0], ['special', c >= 4 ? 15 : 0]], rng) });
      }
    }
    return peak;
  }

  // ── HP バトル（前兆の最後の数ゲーム）──────────────────────────
  // 展開はサーバー（エンジン + js/slot-battle.js）が勝敗を知った上で作り、cue.battleTurn で 1 ゲーム分だけ届く:
  //   { exchanges: { stop1, stop2, stop3 }, after（決着ゲームの KO）, hp: { me, meMax, en, enMax }（このゲームの後） }
  // 画面は停止ごとに攻防を見せ（止まらない）、KO は全停止後の battle finish で見せるだけ。バトルの長さは見せない。
  // 決着ゲームか: cue.battleFinal（battleTurn がない古い応答は battle === 4）
  function isFinal(cue) { return cue.battleTurn ? !!cue.battleFinal : (cue.battleFinal != null ? !!cue.battleFinal : cue.battle === 4); }
  function ours(ex) { return ex.who === 'me' || ex.who === 'ally'; }
  function hpView(cur, bt) { return { me: cur.me, meMax: bt.hp.meMax, enemy: cur.en, enemyMax: bt.hp.enMax }; }
  // 実際に減った HP（dealt があればそれ。決着の一撃はオーバーキルがあるので hits の合計より小さいことがある）
  function hitsSum(ex) { return ex.dealt != null ? ex.dealt | 0 : (ex.hits || []).reduce(function (a, b) { return a + (b | 0); }, 0); }
  // cue.battleTurn → { start: このゲームの前の HP, stops: { stop1: [step], ... }, ko: { from, to, hits, kind, who } | null }
  function battlePlan(ctx) {
    var bt = ctx.cue.battleTurn, H = ctx.heat, e = ctx.enemy;
    if (!bt || !bt.exchanges || !bt.hp) return null;
    var T = ['stop1', 'stop2', 'stop3'], all = [];
    T.forEach(function (t) { (bt.exchanges[t] || []).forEach(function (ex) { all.push(ex); }); });
    (bt.after || []).forEach(function (ex) { all.push(ex); });
    // このゲームの前の HP = 後の HP + このゲームのダメージ
    var cur = { me: bt.hp.me, en: bt.hp.en };
    // who 'me'・'ally'（仲間）の攻撃は敵が受ける、'enemy' はこちらが受ける。減った HP は dealt（オーバーキルを除く）
    all.forEach(function (ex) { var d = hitsSum(ex); if (ours(ex)) cur.en += d; else cur.me += d; });
    var plan = { start: hpView(cur, bt), stops: {}, ko: null };
    T.forEach(function (t) {
      plan.stops[t] = (bt.exchanges[t] || []).map(function (ex) {
        var from = hpView(cur, bt), d = hitsSum(ex);
        if (ours(ex)) cur.en -= d; else cur.me -= d;
        var big = ['crit', 'combo', 'counter', 'magic', 'ally'].indexOf(ex.kind) >= 0, mine = ours(ex);
        var st = { type: 'hp', who: ex.who === 'me' ? 'me' : ex.who === 'ally' ? 'ally' : 'enemy', kind: ex.kind, hits: (ex.hits || []).slice(),
                   dealt: d, from: from, to: hpView(cur, bt),
                   enemy: e, color: mine ? (big ? H : Math.min(H, 3)) : 0, sound: big && mine ? 'gako' : 'battle_hit',
                   lock: true };   // バトルは大きい演出: 停止の後、この攻防を見せ終わるまで次の停止ボタンを押せない（リールは止める）
        if (ex.element) st.element = ex.element;
        return st;
      });
    });
    var ko = (bt.after || [])[0];
    if (ko) {
      var from = hpView(cur, bt), d = hitsSum(ko);
      if (ours(ko)) cur.en -= d; else cur.me -= d;
      plan.ko = { from: from, to: hpView(cur, bt), hits: (ko.hits || []).slice(), kind: ko.kind, who: ko.who, dealt: d };
    }
    return plan;
  }
  // 決着の battle finish に KO（サーバーの after）を付ける
  function attachKo(out, plan) {
    if (!plan || !plan.ko) return;
    out.after.forEach(function (s) {
      if (s.type !== 'battle' || s.phase !== 'finish') return;
      s.from = plan.ko.from; s.to = plan.ko.to; s.hits = plan.ko.hits; s.kind = plan.ko.kind;
      s.dmg = plan.ko.hits.reduce(function (a, b) { return a + b; }, 0);
      s.dealt = plan.ko.dealt;   // 実際に減った HP（= 残り HP。hits はオーバーキルのことがある）
    });
  }

  // ── 告知 ──────────────────────────────────────────────
  function announceText(ctx, ev) {
    var cue = ctx.cue, atStart = findEv(ev, 'at_start');
    if (cue.reveal === 'continue' || findEv(ev, 'continue')) return '継続！';
    if (cue.reveal === 'cz' || findEv(ev, 'cz_start')) return 'CZ突入！';
    if (cue.reveal === 'hiki_win' || findEv(ev, 'hiki_win')) return '引き戻し！';
    var t = (atStart && atStart.kiwami ? '極 ' : '') + 'AT確定！！';
    if (cue.reveal === 'cz_win') return 'CZ成功！ ' + t;
    if (atStart && atStart.ceiling) return '天井到達！ ' + t;
    return t;
  }
  // 告知の本体（確定演出の並び）。where = 入れるタイミング。style で見せ方を変える
  function revealSteps(text, style, rng, kiwami) {
    var s = [];
    if (style === 'blackout') s.push({ type: 'blackout', ms: 900, sound: 'blackout', announce: true });
    if (style === 'kyuin') {
      var gako = rng() >= 0.75;
      s.push({ type: 'kyuin', variant: gako ? 'gako' : 'kyuin', sound: gako ? 'gako' : 'kyuin', announce: true });
    }
    s.push({ type: 'rainbow', text: text, sound: text === '継続！' ? 'continue' : 'fanfare', announce: true });
    s.push({ type: 'telop', color: 5, text: text, sound: null, announce: true });
    if (kiwami) s.push(grandStep(kiwami));   // 極の AT（フリーズ）: 告知の後に極昇格の大演出
    return s;
  }
  // 極昇格の大演出（約10秒・止める。レバーは見せ終わるまで効かない）。1 ゲームに 1 回だけ
  function grandStep(reason) { return { type: 'kiwamiGrand', reason: reason, text: '極', sound: null, announce: true }; }
  function announceWin(out, ctx, ev, rng) {
    var cue = ctx.cue, mode = ctx.mode;
    var text = announceText(ctx, ev);
    var atStart = findEv(ev, 'at_start');
    var kw = atStart && (atStart.kiwami || atStart.freeze) ? (atStart.freeze ? 'freeze' : 'at') : null;
    var timing;
    // 告知のタイミングの乱数はサーバーが毎ゲーム引いた cue.annRoll（0〜1）を使う（後告知かどうかをサーバーも同じ計算で知り、
    // 「いま打っている人」の一覧で告知前の当たりを出さないため）。無ければ（デモ・古い応答）rng。分布は同じ
    var tr = typeof cue.annRoll === 'number' && cue.annRoll >= 0 && cue.annRoll < 1 ? function () { return cue.annRoll; } : rng;
    if (mode === 'cz' || mode === 'challenge' || mode === 'hikimodoshi') timing = 'stop3';   // PUSH の後にその場で告知
    else timing = pickW([['stop3', 35], ['nextLever', 50], ['battle', cue.battle ? 15 : 0]], tr);   // 次ゲームのレバーオン寄り
    out.announce = timing;
    out.timing = timing;
    // フリーズ（極）: レバーが効かなくなる → 暗転 → 逆回転
    if (atStart && atStart.freeze) {
      out.lever.unshift({ type: 'freeze', ms: 3000, reverse: true, sound: 'freeze', announce: true });
      out.announce = timing = 'stop3';
    }
    var hasPush = out.after.some(function (x) { return x.type === 'push' || x.type === 'czPush'; });
    // CZ・継続チャレンジは PUSH を押してから告知する（キュインで先に教えない）
    var style = timing === 'stop3' && (mode === 'cz' || mode === 'challenge' || mode === 'hikimodoshi')
      ? pickW([['blackout', 30], ['plain', 70]], rng)
      : pickW([['kyuin', 40], ['blackout', 30], ['plain', hasPush ? 30 : 10]], rng);
    // 復活: 継続チャレンジでは使わない（7 が 7 個そろえば継続は見えている）
    var revive = timing !== 'nextLever' && mode !== 'challenge' && !(atStart && atStart.freeze) && rng() < 0.12;
    var steps = revealSteps(text, style, rng, kw);

    // バトルの勝ち: このゲームは勝利（敵を KO・「勝利！」）まで、AT確定・CZ突入と mode の切り替えは次のレバー（2 段階）。
    // KO はサーバーが決めた本当の展開なので、負けたふりの「復活」は使わない
    if (isFinal(cue) && !(atStart && atStart.freeze) && mode !== 'cz' && mode !== 'challenge') {
      add(out, 'after', { type: 'battle', phase: 'finish', result: 'win', enemy: ctx.enemy, color: 0, sound: 'battle_hit',
                          special: timing === 'battle' });
      add(out, 'after', { type: 'telop', color: 5, text: '勝利！', sound: 'fanfare', announce: true });
      out.announce = 'nextLever';
      out.next.push({ type: 'leverSound', tone: 'silent', color: 3, sound: null, announce: true });
      out.next = out.next.concat(revealSteps(text, style === 'kyuin' ? 'kyuin' : style === 'blackout' ? 'blackout' : 'plain', rng, kw));
      return;
    }
    if (timing === 'nextLever') {
      // 後告知: この場は何事もなく（バトルなら負けたように）終わり、次のレバーで復活・告知
      if (isFinal(cue)) add(out, 'after', { type: 'battle', phase: 'finish', result: 'lose', enemy: ctx.enemy, color: 0, sound: 'battle_hit' });
      out.next.push({ type: 'leverSound', tone: 'silent', color: 3, sound: null, announce: true });
      if (isFinal(cue) || rng() < 0.3) out.next.push({ type: 'revive', sound: 'kyuin', announce: true });
      out.next = out.next.concat(steps);
      return;
    }
    // 第3停止でキュイン → 全停止後に虹。PUSH があるゲームは押した後に告知する（キュインも PUSH の後）
    if (style === 'kyuin' && !revive && !hasPush) { add(out, 'stop3', steps.shift()); }
    if (isFinal(cue)) {
      if (revive) {
        add(out, 'after', { type: 'battle', phase: 'finish', result: 'lose', enemy: ctx.enemy, color: 0, sound: 'battle_hit' });
      } else {
        add(out, 'after', { type: 'battle', phase: 'finish', result: 'win', enemy: ctx.enemy, color: 0, sound: 'battle_hit',
                            special: timing === 'battle' });
      }
    }
    if (revive) {
      if (!isFinal(cue)) add(out, 'after', { type: 'telop', color: 0, text: '……', sound: null });
      add(out, 'after', { type: 'revive', sound: 'kyuin', announce: true });
    }
    // 継続チャレンジは 7 に関係する演出だけ（告知は虹だけでテロップは足さない）
    if (mode === 'challenge') steps = steps.filter(function (x) { return x.type === 'rainbow'; });
    out.after = out.after.concat(steps);
  }

  // ── 場面ごと ───────────────────────────────────────────
  function sceneNormal(out, ctx, ev, rng) {
    var cue = ctx.cue, H = ctx.heat;
    var zencho = ctx.stage === 'zencho' || cue.stage === 'zencho' || !!cue.battle ||
                 ['at', 'cz', 'fake'].indexOf(cue.reveal) >= 0;
    if (zencho) out.theme = 'zencho';
    // サプライズナビ（通常時・前兆の押し順ベルで、エンジンが cue.surpriseNavi とナビを返したとき）: ナビを光らせて音（文字なし）
    if (cue.surpriseNavi && ctx.navi) add(out, 'lever', { type: 'surpriseNavi', order: ctx.navi.slice(), sound: 'push_appear' });
    // ステージの切り替え（レバー・止まらない）: 空の色が流れて 昼 → 夕方 → 夜 → 前兆ステージ（上がる）/ 戻る（下がる）
    if (cue.stageChange === 'up' || cue.stageChange === 'down') {
      add(out, 'lever', { type: 'stageChange', dir: cue.stageChange, from: ctx.stage || 'day', to: cue.stage || 'day',
                          sound: cue.stageChange === 'up' ? 'stepup' : null });
    }
    var plan = null;
    if (cue.battle) {
      var b = cue.battle;
      plan = battlePlan(ctx);
      var lv = { type: 'battle', phase: b === 1 ? 'start' : isFinal(cue) ? 'final' : 'round', round: b, enemy: ctx.enemy,
                 color: 0, sound: 'battle_hit' };
      if (plan) { lv.hp = plan.start; if (BX) Object.assign(lv, BX.decorate(plan, ctx, rng, false)); }   // 仲間・ゲージ・戦場・違和感（js/slot-scenario-battle.js）
      add(out, 'lever', lv);
      out.lever.unshift(out.lever.pop());   // バトルの画面（HP バー・仲間・戦場）はレバーの最初に（サプライズナビなどより先）
      if (H >= 3) leverExtras(out, H, rng);
      // 停止ごとの攻防（サーバーの展開。止まらない）
      if (plan) ['stop1', 'stop2', 'stop3'].forEach(function (t) { plan.stops[t].forEach(function (st) { add(out, t, st); }); });
    } else {
      // 前兆のステージでは、たまに液晶がざわつく（白）
      var got = chain(out, H, { rate: zencho ? RATE.zencho : RATE.normal, win: ctx.win, push: ctx.push == null, t5: ctx.t5, cutins: true,
                                stage: cue.stage || ctx.stage }, rng);
      if (zencho && got < 0 && rng() < 0.25) add(out, 'lever', { type: 'zenchoAura', color: 0 });
    }
    // 前兆の決着ゲーム: PUSH（色 = cue.push）
    if (ctx.push != null) decisivePush(out, Math.min(ctx.push, H), rng, 'push');
    if (ctx.win) announceWin(out, ctx, ev, rng);
    else if (isFinal(cue)) add(out, 'after', { type: 'battle', phase: 'finish', result: 'lose', enemy: ctx.enemy, color: 0, sound: 'battle_hit' });
    else if (cue.reveal === 'fake') add(out, 'after', { type: 'telop', color: 0, text: '……', sound: null });
    if (plan) attachKo(out, plan);
  }

  function sceneCz(out, ctx, ev, rng) {
    var cue = ctx.cue, H = ctx.heat;
    out.theme = 'cz';
    add(out, 'lever', { type: 'czBand', left: ctx.cz && typeof ctx.cz.left === 'number' ? Math.max(0, ctx.cz.left - 1) : null, color: 0 });
    chain(out, H, { rate: RATE.cz, win: ctx.win, t5: ctx.t5, cutins: true }, rng);
    if (ctx.push != null) decisivePush(out, Math.min(ctx.push, H), rng, 'czPush');
    if (ctx.win) announceWin(out, ctx, ev, rng);
    else if (cue.reveal === 'cz_lose') add(out, 'after', { type: 'fail', kind: 'cz', text: 'CZ失敗……', sound: 'at_end' });
  }

  // 上乗せの一部は 7-7-7 で見せる（AT 中・ハズレのゲームだけ。G 数が大きいほど多い）。リールは画面が stopsFor(sevenLine) で止める
  var SEVEN_UW = [[50, 0.6], [30, 0.4], [20, 0.3], [10, 0.2]];
  function sevenLineUw(out, ctx, ups, rng) {
    if (!ups.length || ctx.koyaku !== 'miss') return false;
    var total = ups.reduce(function (a, e) { return a + (e.games | 0); }, 0), p = 0;
    for (var i = 0; i < SEVEN_UW.length; i++) if (total >= SEVEN_UW[i][0]) { p = SEVEN_UW[i][1]; break; }
    if (!(rng() < p)) return false;
    out.sevenLine = true;
    var look = uwanoseLook(total, ctx.kiwami);
    add(out, 'stop3', { type: 'sevenLineUwanose', amount: total, color: look.color, sound: total >= 50 ? 'kyuin' : 'gako', announce: true });
    return true;
  }

  // ナビ消失（エンジンの cue.naviHidden・ナビなし）: ①②③ の代わりに「？？？」
  function naviHidden(out, ctx) { if (ctx.cue.naviHidden && !ctx.navi) add(out, 'lever', { type: 'naviHidden', sound: 'navi' }); }

  function sceneDecide(out, ctx, ev, rng) {
    var H = ctx.heat;
    if (ctx.navi) add(out, 'lever', { type: 'navi', order: ctx.navi.slice(), sound: 'navi' });
    naviHidden(out, ctx);
    // 毎ゲームの小さな上乗せ（small: true・+1〜5G / 極 +3〜8G）は軽く「+NG」をカウンターへ（止めない）。
    // 玉・ドラム・7揃いは大きい上乗せだけ
    var allUps = allEv(ctx.events, 'uwanose');
    var smalls = allUps.filter(function (e) { return e.small; }), ups0 = allUps.filter(function (e) { return !e.small; });
    smalls.forEach(function (e) {
      add(out, 'stop3', { type: 'smallUp', amount: e.games | 0, sound: 'payout_tick' });
      add(out, 'after', { type: 'counter', target: 'decide', add: e.games | 0 });
    });
    if (sevenLineUw(out, ctx, ups0, rng)) {
      // 7 揃いの上乗せ: 玉・ドラムの代わりに、第3停止で「7揃い！ +NG」→ 全停止後に数える
      ups0.forEach(function (e) { add(out, 'after', { type: 'counter', target: 'decide', add: e.games | 0 }); });
      intrude(out, ctx, rng);
      decideEnd(out, ctx);
      return;
    }
    // 上乗せチャンスの玉: 低い色で出て、停止ごとに色が上がる（熱さまで。たまに途中止まり）
    var peak = H;
    if (H >= 2 && rng() < 0.15) peak = H - 1;
    var c = Math.min(peak, pickW([[0, 45], [1, 40], [2, 15]], rng));
    add(out, 'lever', { type: 'orb', phase: 'appear', color: c, sound: null });
    var T = ['stop1', 'stop2'];
    for (var i = 0; i < T.length; i++) {
      var to = i === T.length - 1 && rng() < 0.6 ? peak : Math.min(peak, c + (rng() < 0.5 ? 1 : 0));
      if (to > c) { c = to; add(out, T[i], { type: 'orb', phase: 'up', color: c, sound: 'stepup' }); }
      // （ベル揃いなどのゲームに煽りは足さない。玉の色の変化だけ）
    }
    if (peak > c) { c = peak; add(out, 'stop3', { type: 'orb', phase: 'up', color: c, sound: 'stepup' }); }
    var ups = ups0;
    if (ups.length) {
      var late = c >= 3 && rng() < 0.25;                                // 後乗せ: 一度「…」に見せてから来る
      add(out, 'stop3', { type: 'orb', phase: 'break', empty: late, color: c, sound: late ? null : 'gako' });
      for (var u = 0; u < ups.length; u++) {
        var g = ups[u].games | 0, look = uwanoseLook(g, ctx.kiwami);
        var where = late ? 'after' : 'stop3';
        if (late && u === 0) add(out, 'after', { type: 'telop', color: c, text: '後乗せ！？', sound: 'telop' });
        add(out, where, { type: 'uwanose', amount: g, size: look.size, color: look.color, shake: look.shake, kiwami: !!ctx.kiwami,
                          late: late, phase: 'decide', sound: g >= 50 ? 'uwanose_big' : 'uwanose_small', announce: true,
                          drum: true, climb: drumClimb(g, rng) });
        add(out, 'after', { type: 'counter', target: 'decide', add: g });
      }
      intrude(out, ctx, rng);
    } else {
      // 大きい上乗せなし: 玉は静かに消える（「…」の空振りは見せない。小さな上乗せは毎ゲームある）
      add(out, 'stop3', { type: 'orb', phase: 'break', empty: true, quiet: true, color: c, sound: null });
    }
    decideEnd(out, ctx);
  }
  function decideEnd(out, ctx) {
    // 延長（決定フェーズの最後・1回だけ）: 「延長！ +5G」
    var ext = findEv(ctx.events, 'decide_extend');
    if (ext || ctx.cue.reveal === 'extend') {
      add(out, 'after', { type: 'extend', games: ext ? ext.games | 0 : 5, text: '延長！', sound: 'uwanose_big', announce: true });
    }
    var end = findEv(ctx.events, 'decide_end');
    if (end) add(out, 'after', { type: 'decideTotal', total: end.games | 0, sound: 'fanfare', kiwami: !!ctx.kiwami });
  }

  // AT 本編の昇格バトル（サーバーの cue.promoBattle・battle・battleTurn・battleFinal）: 前兆バトルと同じ HP バトルを AT の上で見せる。
  // 最初のゲームだけ「極への昇格バトル」の帯。決着ゲームも見た目は同じ（予告しない）。勝ち = kiwami_up(battle) → 大演出、負け = 「……」で静かに続く。
  // 攻防の色は金まで（虹は KO の後の告知だけ）
  function promoBattle(out, ctx, ev, rng) {
    var cue = ctx.cue;
    if (!cue.promoBattle || !cue.battle) return null;
    var plan = battlePlan(ctx);
    var lv = { type: 'battle', phase: cue.battle === 1 ? 'promoStart' : 'round', promo: true, round: cue.battle, enemy: ctx.enemy, color: 0, sound: 'battle_hit' };
    if (plan) { lv.hp = plan.start; if (BX) Object.assign(lv, BX.decorate(plan, ctx, rng || Math.random, true)); }
    add(out, 'lever', lv);
    if (plan) ['stop1', 'stop2', 'stop3'].forEach(function (t) {
      plan.stops[t].forEach(function (st) { st.color = Math.min(st.color | 0, 4); st.promo = true; add(out, t, st); });
    });
    if (cue.battleFinal) {
      var win = allEv(ev, 'kiwami_up').some(function (e) { return e.reason === 'battle'; });
      add(out, 'after', { type: 'battle', phase: 'finish', result: win ? 'win' : 'lose', promo: true, enemy: ctx.enemy, color: 0, sound: 'battle_hit' });
      if (plan) attachKo(out, plan);
      if (win) kiwamiSteps(out, ev, ['battle']);
      else add(out, 'after', { type: 'telop', color: 0, text: '……', sound: null });
    }
    return plan || true;
  }

  function sceneAt(out, ctx, ev, rng) {
    var H = ctx.heat;
    if (ctx.navi) add(out, 'lever', { type: 'navi', order: ctx.navi.slice(), sound: 'navi' });
    naviHidden(out, ctx);
    if (!promoBattle(out, ctx, ev, rng)) atTeaser(out, ctx, rng);   // バトル中はバトルが主役（予告の発展は出さない）
    var ups = allEv(ctx.events, 'uwanose');
    var seven = sevenLineUw(out, ctx, ups, rng);
    for (var u = 0; u < ups.length && !seven; u++) {
      var g = ups[u].games | 0, look = uwanoseLook(g, ctx.kiwami);
      add(out, 'after', { type: 'uwanose', amount: g, size: look.size, color: look.color, shake: look.shake, kiwami: !!ctx.kiwami,
                          late: false, phase: 'at', cutin: true, sound: g >= 50 ? 'uwanose_big' : 'uwanose_small', announce: true });
    }
    add(out, 'after', { type: 'counter', target: 'at', add: ups.reduce(function (a, e) { return a + (e.games | 0); }, 0) - 1 });
    kiwamiSteps(out, ctx.events, ['chance', 'battle']);
    intrude(out, ctx, rng);
    if (findEv(ctx.events, 'challenge_start')) {
      var bg = Math.max(1, Math.min(5, ctx.bg | 0 || 1));
      add(out, 'after', { type: 'challengeStart', bg: bg, text: ['', '普通', 'チャンス', 'チャンス！！', '激アツ', '継続確定'][bg], sound: 'telop' });
    }
  }

  // AT 中（決定フェーズ以外）の予告: ベル・リプレイ・ハズレのゲームには出さない。
  // 上乗せ・極への昇格があるゲームだけ発展する予告、レア小役は軽いもの1つ（＋違和感）。
  function atTeaser(out, ctx, rng) {
    var real = !!(findEv(ctx.events, 'uwanose') || findEv(ctx.events, 'kiwami_up'));
    if (real) chain(out, ctx.heat, { rate: RATE.at, win: false, t5: ctx.t5 }, rng);
    else if (RARE.indexOf(ctx.koyaku) >= 0 && ctx.heat >= 1) lightLever(out, Math.min(2, ctx.heat), ctx, rng);
  }

  // 極への昇格（AT 本編のチャンス目・昇格バトル・継続チャレンジの逆転/継続）: 昇格の告知の後に大演出を 1 回だけ。
  // フリーズ（AT 当選）の昇格は告知（revealSteps）に入れる
  function kiwamiSteps(out, events, reasons) {
    var e = allEv(events, 'kiwami_up').filter(function (k) { return reasons.indexOf(k.reason) >= 0; })[0];
    if (e && !hasGrand(out)) out.after.push(grandStep(e.reason));
  }
  function hasGrand(out) { return out.after.concat(out.next).some(function (x) { return x.type === 'kiwamiGrand'; }); }

  function sceneChallenge(out, ctx, ev, rng) {
    var cue = ctx.cue, H = ctx.heat;
    var pre = ctx.challenge || null;
    var seven = findEv(ctx.events, 'seven');
    var gotAfter = seven ? seven.got | 0 : pre ? pre.got | 0 : 0;
    var gotBefore = seven ? gotAfter - (seven.count | 0) : pre ? pre.got | 0 : 0;
    if (ctx.navi) add(out, 'lever', { type: 'navi', order: ctx.navi.slice(), sound: 'navi' });
    naviHidden(out, ctx);
    if (pre && pre.bonus) return sceneBonus(out, ctx, pre, seven);
    var leftBefore = pre && typeof pre.left === 'number' ? pre.left : null;
    // 残りゲーム数のカウンター（AT・CZ と同じ数え方: ゲーム中はこのゲームを含めた残り = 最後のゲームは「残り1G」、終わったら 1G 減らす）
    add(out, 'lever', { type: 'counter', target: 'challenge', gamesLeft: leftBefore, got: gotBefore });
    if (leftBefore != null) out.after.unshift({ type: 'counter', target: 'challenge', gamesLeft: Math.max(0, leftBefore - 1) });
    var count = seven ? seven.count | 0 : cue.sevens | 0;
    var cont = findEv(ctx.events, 'continue');
    var final = ctx.push != null || leftBefore === 1;
    // ラスト1G: 4 個以下なら「7-7-7 で大逆転!?」（リールに 7 の影）、5 個以上なら「あと N 個！」
    if (leftBefore === 1) {
      var need = Math.max(0, 7 - gotBefore);
      add(out, 'lever', { type: 'lastGame', text: 'ラスト1G', reversal: gotBefore <= 4, need: need,
                          sub: gotBefore <= 4 ? '7-7-7で大逆転!?' : 'あと ' + need + ' 個！', sound: 'telop' });
    } else if (7 - gotBefore <= 2 && gotBefore < 7) {
      // 5・6 個: メーターが鼓動する（「あと1個」は大きく）
      add(out, 'lever', { type: 'sevenHeart', got: gotBefore, n: 7 - gotBefore, sound: 'heartbeat' });
    }
    // 7予告（レバー）: このゲームの 7 の数をルーレットで当てる。たまに多めに止まってから「…」で本当の数に直す（上振れのガセだけ）。
    // 7 が 7 個に届くゲームでは出さない（「？」も出さない）。出す割合 約45%、「？」は約45%（ラスト1G は必ず「？」）。止められない（block）
    var rouletteOn = false;
    if (gotBefore + count < 7 && rng() < 0.45) {
      rouletteOn = true;
      var mystery = final || rng() < 0.42;
      var r = { type: 'sevenRoulette', count: mystery ? null : count, mystery: mystery, sound: 'stepup' };
      if (!mystery && count >= 1 && H >= 3 && rng() < (H >= 4 ? 0.4 : 0.25)) r.under = Math.floor(rng() * count);   // 矛盾: 予告より多く出る
      else if (!mystery && count < 3 && rng() < 0.15) r.gase = count + 1 + Math.floor(rng() * (3 - count));
      add(out, 'lever', r);
    }
    // 7テンパイ（停止ごと）: 止めたリールに 7 が見えていれば枠が光り 7 の影がちらつく（どのリールかは画面が見て決める）
    if (count > 0) ['stop1', 'stop2', 'stop3'].forEach(function (t) { add(out, t, { type: 'sevenTenpai' }); });
    // 7の雨（レバー）: このゲームに 7 が来る合図（7 が多いほど・熱いほど出やすい）。7 が 0 個のときは熱いゲームでまれに（ガセ）。
    // 7予告ルーレットと同じゲームには出さない（どちらか 1 つ）・7 が 7 個に届くゲームには出さない。見せ終わるまで停止できない（block）
    var leverRain = false;
    if (!rouletteOn && gotBefore + count < 7) {
      var pr = count >= 1 ? Math.min(0.6, 0.12 + 0.08 * count + 0.05 * Math.max(0, H - 2)) : H >= 3 ? 0.04 : 0;
      if (rng() < pr) { leverRain = true; add(out, 'lever', { type: 'sevenRain', color: Math.min(H, 4), text: '7が来る…!?' }); }
    }
    // 7の雨（第3停止・熱いときだけ・7 が 0 個のゲーム）: 7 が降って「まだまだ！」（数は変わらない）。レバーの雨と同じゲームには出さない
    if (!leverRain && count === 0 && !final && H >= 3 && rng() < 0.5) add(out, 'stop3', { type: 'sevenRain', color: Math.min(H, 4), text: 'まだまだ！' });
    // 集めた 7 の色 = 熱さ（虹は このゲームで継続するときだけ）
    var sevenColor = cont ? H : Math.min(H, 4);
    var flyN = seven ? Math.max(0, Math.min(seven.count | 0, 7 - gotBefore)) : 0;   // 7 個を超えた分はボーナス（bonusStart）
    if (cue.sevenLine && cont && cont.reversal) {
      // 逆転継続: PUSH → 7-7-7 → 7 が飛ぶ → 虹 → 奇跡の逆転
      decisivePush(out, Math.min(ctx.push != null ? ctx.push : H, H), rng, 'push');
      add(out, 'after', { type: 'reversal777', sound: 'reversal', announce: true });
      if (flyN > 0) add(out, 'after', { type: 'sevenFly', count: flyN, got: Math.min(7, gotAfter), color: sevenColor, sound: 'seven_get' });
      out.announce = 'stop3';
      out.after.push({ type: 'rainbow', text: '奇跡の逆転！', sound: 'continue', announce: true });
      kiwamiSteps(out, ctx.events, ['reversal', 'continue']);
      bonusSteps(out, ctx);
      return;
    }
    if (flyN > 0) add(out, 'after', { type: 'sevenFly', count: flyN, got: Math.min(7, gotAfter), color: sevenColor, sound: 'seven_get' });
    if (ctx.push != null) decisivePush(out, Math.min(ctx.push, H), rng, 'push');
    if (cue.reveal === 'retry' || findEv(ctx.events, 'challenge_retry')) {
      // 再チャレンジ: 「あと N 個…」で一度終わったように見せて「もう一回！」（復活風）→ メーターを 0 に戻して新しい継続チャレンジ
      out.announce = 'stop3';
      add(out, 'after', { type: 'retry', remain: Math.max(0, 7 - gotAfter), text: 'もう一回！', sound: 'kyuin', announce: true });
      var rbg = Math.max(1, Math.min(5, ctx.bg | 0 || 1));
      add(out, 'after', { type: 'challengeStart', bg: rbg, text: ['', '普通', 'チャンス', 'チャンス！！', '激アツ', '継続確定'][rbg], sound: 'telop' });
      return;
    }
    if (ctx.win) {
      announceWin(out, ctx, ev, rng);
      kiwamiSteps(out, ctx.events, ['reversal', 'continue']);
      bonusSteps(out, ctx);
    } else if (cue.reveal === 'end') {
      add(out, 'after', { type: 'fail', kind: 'challenge', remain: Math.max(0, 7 - gotAfter), text: 'あと' + Math.max(0, 7 - gotAfter) + '個…', sound: 'at_end' });
    } else if (ctx.push == null && gotAfter < 7 && 7 - gotAfter <= 2 && seven && seven.count > 0) {
      add(out, 'after', { type: 'remain', n: 7 - gotAfter, gamesLeft: leftBefore != null ? leftBefore - 1 : null, sound: 'telop' });
    }
  }

  // ── ボーナスタイム（継続チャレンジで 7 を 7 個集めた後、10G まで。超えた 7 は 1 個 +NG）──
  // 継続のゲーム: 虹の「継続！」の後に bonusStart（継続確定！ BONUS TIME）。最後のゲームで集めきったときは bonusEnd だけ。
  // ボーナスタイム中: PUSH・予告なし。7 テンパイと、集めた 7 が「+NG」になってボーナスカウンターへ飛ぶ（bonusSeven）。最後に bonusEnd
  function bonusSteps(out, ctx) {
    var ev = ctx.events, b = allEv(ev, 'seven_bonus'), end = findEv(ev, 'challenge_bonus_end');
    var first = b.reduce(function (a, e) { return a + (e.games | 0); }, 0);
    if (!findEv(ev, 'continue')) return;
    var left = ctx.challenge && typeof ctx.challenge.left === 'number' ? ctx.challenge.left - 1 : 1;   // このゲームの後の残りG
    if (end) { /* 下で bonusEnd */ } else if (left <= 0) return;
    if (!end) add(out, 'after', { type: 'bonusStart', text: '継続確定！', games: first, sound: 'kiwami_up', announce: true });
    else add(out, 'after', { type: 'bonusEnd', extra: end.extra | 0, games: end.games | 0, sound: 'fanfare', announce: true });
  }
  function sceneBonus(out, ctx, pre, seven) {
    var count = seven ? seven.count | 0 : ctx.cue.sevens | 0;
    out.theme = 'bonus';
    add(out, 'lever', { type: 'counter', target: 'challenge', gamesLeft: typeof pre.left === 'number' ? pre.left : null, got: pre.got | 0 });
    if (typeof pre.left === 'number') out.after.unshift({ type: 'counter', target: 'challenge', gamesLeft: Math.max(0, pre.left - 1) });
    if (count > 0) ['stop1', 'stop2', 'stop3'].forEach(function (t) { add(out, t, { type: 'sevenTenpai' }); });
    allEv(ctx.events, 'seven_bonus').forEach(function (e) {
      add(out, 'after', { type: 'bonusSeven', count: e.count | 0, games: e.games | 0, sound: 'seven_get', announce: true });
    });
    var end = findEv(ctx.events, 'challenge_bonus_end');
    if (end) add(out, 'after', { type: 'bonusEnd', extra: end.extra | 0, games: end.games | 0, sound: 'fanfare', announce: true });
  }

  // 引き戻しゾーン（継続チャレンジ失敗の後・抽選ゾーン）: 帯と残りG・熱さの予告・最後のゲーム（と成功のゲーム）は決着の PUSH。
  // 成功 →「引き戻し！」の虹 → 決定フェーズへ。失敗（最後のゲーム）→「引き戻しならず……」→ AT 終了画面（slot.js が at_end で出す）
  function sceneHiki(out, ctx, ev, rng) {
    var cue = ctx.cue, H = ctx.heat;
    out.theme = 'hiki';
    var left = ctx.hiki && typeof ctx.hiki.left === 'number' ? Math.max(0, ctx.hiki.left - 1) : null;
    add(out, 'lever', { type: 'hikiBand', left: left, last: left === 0, color: 0 });
    chain(out, H, { rate: RATE.hikimodoshi, win: ctx.win, t5: ctx.t5, cutins: true, stage: 'night' }, rng);
    if (ctx.push != null) decisivePush(out, Math.min(ctx.push, H), rng, 'push');
    if (ctx.win) announceWin(out, ctx, ev, rng);
    else if (cue.reveal === 'hiki_lose') add(out, 'after', { type: 'fail', kind: 'hiki', text: '引き戻しならず……', sound: 'at_end' });
  }

  // ドラム式上乗せ: 数字がスロットのドラムのように回って止まる。ときどき小さい数で一度止まってから上がる（本当の G 数まで）
  var DRUM_STEPS = [10, 20, 30, 50, 100, 200, 300];
  function drumClimb(g, rng) {
    var below = DRUM_STEPS.filter(function (v) { return v < g; });
    if (!below.length || rng() >= 0.35) return [];
    var a = one(below, rng), out = [a];
    var mid = below.filter(function (v) { return v > a; });
    if (mid.length && rng() < 0.3) out.push(one(mid, rng));
    return out;
  }

  // 乱入: 大きい上乗せ（+50G 以上）・極への昇格で、速報・ランキングの誰かが「おめでとう」と割り込む（決定フェーズ・AT 本編だけ・60%）
  var INTRUDE_TEXT = ['おめでとう！！', 'すごい！！', 'うらやましい…！', 'ナイス上乗せ！', 'やるじゃん！'];
  function intrude(out, ctx, rng) {
    var big = allEv(ctx.events, 'uwanose').some(function (e) { return (e.games | 0) >= 50; });
    var kw = !!findEv(ctx.events, 'kiwami_up');
    if (!big && !kw) return;
    if (rng() >= 0.6) return;
    add(out, 'after', { type: 'intrude', text: kw ? '極おめでとう！！' : one(INTRUDE_TEXT, rng), sound: 'cutin' });
  }

  // 第3弾の追加演出（色の上限・確定の規則は同じ。AT のふつうのゲームと継続チャレンジには出さない）
  function extras(out, c, rng) {
    var lottery = ['normal', 'cz', 'hikimodoshi'].indexOf(c.mode) >= 0;
    var H = c.heat;
    // ボタン色変化（レバーで点く）: 赤以上の 30%、緑はほかの演出があるときだけ 8%。虹はこのゲームの当選だけ（それ以外は金まで）
    if (lottery && (H >= 3 ? rng() < 0.3 : H === 2 && hasAny(out) && rng() < 0.08)) {
      add(out, 'lever', { type: 'btnTint', color: c.win ? H : Math.min(H, 4) });
    }
    // 図柄変化（停止後）: 赤以上の 25%。見えているベル・7 が一瞬 金（赤なら赤金）に光る。見た目だけ
    if (lottery && H >= 3 && rng() < 0.25) {
      add(out, one(['stop1', 'stop2', 'stop3'], rng), { type: 'symGold', color: Math.min(H, 4) });
    }
    // リーチ目（確定目）: このゲームの当選を（後で）告知するときの約10%。停止形は画面が Reels.reachStops で選ぶ（できなければ出さない）
    if (c.win && lottery && (out.announce === 'stop3' || out.announce === 'nextLever') && rng() < 0.1) {
      out.reach = true;
      add(out, 'stop3', { type: 'reachMe', sound: null, announce: true });
    }
    // プレミア（AT 当選の約1/50。ctx.premium = true で強制）: 告知の虹の直後に、短い祝福（止める）
    if (findEv(c.events, 'at_start') && (c.premium || rng() < 0.02)) {
      var where = out.next.some(isRainbow) ? 'next' : 'after';
      var list = out[where], k = -1;
      for (var i = 0; i < list.length; i++) if (isRainbow(list[i])) k = i;
      list.splice(k + 1, 0, { type: 'premium', text: 'PREMIUM', sound: 'premium', announce: true });
      out.premium = true;
    }
  }
  function isRainbow(s) { return s.type === 'rainbow'; }

  // ── 違和感・矛盾の演出（仕様 7）。当たり（真実）・熱いときほど起きる。外れでもまれ。結果は変えない ──
  function oddities(out, c, rng) {
    var lottery = ['normal', 'cz', 'hikimodoshi'].indexOf(c.mode) >= 0, H = c.heat, cue = c.cue;
    if (lottery) {
      // 2. ステップアップの逆走: 5 段まで行くステップアップの一部は、一度戻ってから一気に 5 段（外れでまれに戻ったまま）
      TIMINGS.forEach(function (t) { out[t].forEach(function (st) {
        if (st.type !== 'stepup' || st.level !== 5) return;
        if (rng() < 0.25) st.reverse = true;
        else if (!c.win && rng() < 0.05) st.reverse = 'stay';
      }); });
      // 8. カットインの取り違え: 自分のはずが敵キャラ（赤以上の一部）。金以上なら敵が「……」（熱い）
      out.lever.concat(out.stop3).forEach(function (st) {
        if (st.type !== 'cutin' || st.rival || (st.color | 0) < 3 || rng() >= 0.2) return;
        st.swap = true;
        if ((st.color | 0) >= 4 && rng() < 0.5) st.hush = true;
      });
      // 4. 無音停止: 3 つとも無音は当たりのときだけ。1〜2 個は赤以上の一部
      var silent = [];
      if (c.win && rng() < 0.12) silent = [1, 2, 3];
      else if (H >= 3 && rng() < 0.15) { silent = [1 + Math.floor(rng() * 3)]; if (rng() < 0.35) silent.push(1 + (silent[0] % 3)); }
      silent.sort();
      out.silent = silent;
      silent.forEach(function (n) { add(out, 'stop' + n, { type: 'silentStop', announce: silent.length === 3 }); });
      // 6. ランプの裏切り: 熱い演出の途中でランプが真っ暗（赤以上の一部）／何も起きていないのにランプだけ金（金以上の一部）
      if (H >= 3 && rng() < 0.12) add(out, one(['stop1', 'stop2'], rng), { type: 'lampDark' });
      if (H >= 4 && rng() < 0.15) add(out, 'lever', { type: 'lampOnly', color: 4 });
      // 3. テロップの書き換え: 外れに見えた当たり（後告知）で「残念…」が一瞬「確定」に化ける。ガセ（外れ）はまれに「確…？」まで
      if (c.win && out.announce === 'nextLever' && rng() < 0.35) add(out, 'after', { type: 'telopGlitch', text: '残念…', flash: '確定', announce: true });
      else if (!c.win && cue.reveal === 'fake' && !cue.battle && rng() < 0.05) add(out, 'after', { type: 'telopGlitch', text: '残念…', flash: '確…？' });
    }
    if (c.mode === 'challenge' && c.challenge && !c.challenge.bonus) {
      var pre = c.challenge, fly = out.after.filter(function (st) { return st.type === 'sevenFly'; })[0];
      var sev = findEv(c.events, 'seven');
      // 9. 見えない 7: リールに見える 7 を 1 個減らし、メーターのマスは光る（最後の 1 個は液晶の上から）。7 が 1 個以上のゲームだけ・熱いほど多い
      if (fly && sev && (sev.count | 0) >= 1 && !cue.sevenLine && c.koyaku !== 'chance' && rng() < (H >= 3 ? 0.2 : 0.05)) {
        out.hiddenSeven = true; fly.hidden = 1;
      }
      // 10. 溢れたメーター: 5・6 個のとき、メーターが一瞬満タンに見える（熱いほど多い）
      if ((pre.got | 0) >= 5 && (pre.got | 0) < 7 && rng() < (H >= 3 ? 0.3 : 0.05)) add(out, 'lever', { type: 'meterOverflow' });
    }
  }

  // ── 入口 ──────────────────────────────────────────────
  function build(ctx, rng) {
    rng = rng || Math.random;
    ctx = ctx || {};
    var cue = ctx.cue || {};
    var events = Array.isArray(ctx.events) ? ctx.events : [];
    var c = {
      mode: ['normal', 'zencho', 'cz', 'decide', 'at', 'challenge', 'hikimodoshi'].indexOf(ctx.mode) >= 0 ? ctx.mode : 'normal',
      stage: ctx.stage || cue.stage || 'day',
      heat: clampHeat(ctx.heat != null ? ctx.heat : cue.heat),
      enemy: Math.max(1, Math.min(3, (ctx.enemy != null ? ctx.enemy : cue.enemy) | 0 || 1)),
      bg: ctx.bg != null ? ctx.bg : cue.bg,
      push: ctx.push != null ? clampHeat(ctx.push) : cue.push != null ? clampHeat(cue.push) : null,
      koyaku: ctx.koyaku || 'miss', cue: cue, events: events,
      navi: Array.isArray(ctx.navi) ? ctx.navi : null, kiwami: !!ctx.kiwami,
      win: typeof ctx.win === 'boolean' ? ctx.win : winOf(cue, events),
      challenge: ctx.challenge || null, cz: ctx.cz || null, hiki: ctx.hiki || null, premium: ctx.premium === true
    };
    if (c.mode === 'zencho') { c.mode = 'normal'; c.stage = 'zencho'; }
    // 虹（5）の予告の文字。このゲームで告知する当選だけ行き先を書く（告知前に行き先を漏らさない）
    c.t5 = c.win ? t5Text(cue, events) : null;
    var out = new Out();
    if (c.kiwami) out.theme = 'kiwami';

    if (c.mode === 'cz') sceneCz(out, c, events, rng);
    else if (c.mode === 'decide') sceneDecide(out, c, events, rng);
    else if (c.mode === 'at') sceneAt(out, c, events, rng);
    else if (c.mode === 'challenge') sceneChallenge(out, c, events, rng);
    else if (c.mode === 'hikimodoshi') sceneHiki(out, c, events, rng);
    else sceneNormal(out, c, events, rng);
    if (c.kiwami && out.theme !== 'kiwami') out.theme = 'kiwami';

    // AT 中以外で AT が始まった（天井など、上で告知していない当選）
    if (c.win && !out.announce) announceWin(out, c, events, rng);
    // レア小役の違和感（停止音・枠の光・ランプ）
    if (RARE.indexOf(c.koyaku) >= 0 && c.mode !== 'challenge') {
      out.stop1.unshift({ type: 'rareSign', koyaku: c.koyaku, sound: 'reel_stop_special', lamp: c.koyaku === 'chance' ? 'blink' : 'glow' });
    }
    if (findEv(events, 'ending')) out.after.push({ type: 'ending', text: 'ENDING', sound: 'ending' });
    extras(out, c, rng);
    oddities(out, c, rng);
    if (FX4) FX4.decorate(out, c, rng, { add: add, hasAny: hasAny });
    if (FX5) FX5.decorate(out, c, rng, { add: add, hasAny: hasAny });
    if (FX6) FX6.decorate(out, c, rng, { add: add, hasAny: hasAny });
    if (FX7) FX7.decorate(out, c, rng, { add: add, hasAny: hasAny });
    setBlock(out);
    return out;
  }

  function t5Text(cue, events) {
    if (cue.reveal === 'continue' || findEv(events, 'continue')) return '継続確定！！';
    if (cue.reveal === 'cz' || findEv(events, 'cz_start')) return 'CZ確定！！';
    if (cue.reveal === 'hiki_win' || findEv(events, 'hiki_win')) return '引き戻し確定！！';
    return 'AT確定！！';
  }

  // block = リール（停止）を待たせるか。lever / stop1〜3 では reelDelay・reelHold・freeze だけが待たせ、
  // ほかは停止と並行して再生する。after / next（全停止後・次のレバー）は順番に見せるので待たせる（counter・leverSound を除く）
  // 大事な演出（スマホ通知・宝箱・先読みカウントダウンの大きい数字）も見せ終わるまで停止できない（宝箱が第3停止で開くときは最後のリールを止めない）。
  // ステップの hold: true も同じ（役物落下・金のひび割れ・金の群れ・5 人の観戦者など）
  var BLOCK_REEL = ['reelDelay', 'reelHold', 'freeze', 'cutin', 'sevenRoulette', 'stageChange', 'phoneNotif', 'treasure', 'countdown', 'sevenRain'];
  var NOBLOCK_AFTER = ['counter', 'leverSound'];
  function setBlock(out) {
    TIMINGS.concat(['next']).forEach(function (t) {
      out[t].forEach(function (s) {
        s.block = t === 'after' || t === 'next' ? NOBLOCK_AFTER.indexOf(s.type) < 0 : BLOCK_REEL.indexOf(s.type) >= 0 || s.hold === true;
      });
    });
  }

  // 1ゲームで何か演出が出るか（頻度の確認・オートの待ち時間の判断に使う）。next は次のゲームの分なので数えない
  // 先読みカウントダウン（液晶の隅の数字）は表示の一部なので数えない
  function hasAny(sc) {
    for (var i = 0; i < TIMINGS.length; i++) if (sc[TIMINGS[i]].some(function (s) { return s.type !== 'countdown'; })) return true;
    return false;
  }

  return { build: build, winOf: winOf, context: context, hasAny: hasAny, uwanoseLook: uwanoseLook,
           TYPES: TYPES, CONFIRM: CONFIRM, BLOCK_REEL: BLOCK_REEL, TIMINGS: TIMINGS, COLOR_NAMES: COLOR_NAMES, RATE: RATE };
});

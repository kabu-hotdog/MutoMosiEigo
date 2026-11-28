// 演出シナリオ（純粋関数・UMD・DOM なし）。見た目だけを組み立て、ゲームの結果には影響しない。
// エンジンが結果を知った上で引いた熱さ（cue.heat 0〜5）と、画面に返る情報（cue / events / 回す前の public state）から、
// 1ゲームの「タイミングごとの演出ステップの並び」を作る。描画は js/slot-stage.js、音は js/slot-audio.js（step.sound）。
//
// 色（熱さ）: 0 白(なし) < 1 青 < 2 緑 < 3 赤 < 4 金 < 5 虹。虹は確定。
// タイミング: lever / stop1 / stop2 / stop3 / after（全停止後）。next = 次ゲームのレバーで再生する分（後告知）。
//
// build(ctx, rng) → { lever, stop1, stop2, stop3, after, next, announce, theme, battleHp }
//   battleHp: 前兆バトル（HP バトル）の続きに渡す HP（次のゲームの ctx.battleHp に入れる。決着・バトル外は null）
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
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotScenario = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var TIMINGS = ['lever', 'stop1', 'stop2', 'stop3', 'after'];
  var CHAIN_T = ['lever', 'stop1', 'stop2', 'stop3'];
  var RARE = ['cherry', 'watermelon', 'chance'];
  var COLOR_NAMES = ['white', 'blue', 'green', 'red', 'gold', 'rainbow'];
  // 確定系（win のときだけ）
  var CONFIRM = ['rainbow', 'blackout', 'freeze', 'kyuin', 'revive', 'reversal777'];
  // ステップの種類（slot-stage.js はこれを全部描けること）
  var TYPES = [
    // 予告・発展
    'telop', 'serif', 'cutin', 'stepup', 'flash', 'tint', 'leverSound', 'reelDelay', 'reelDark', 'reelHold',
    'push', 'battle', 'hp', 'rareSign', 'zenchoAura',
    // 告知（確定）
    'revive', 'blackout', 'rainbow', 'kyuin', 'freeze',
    // AT・決定フェーズ・継続チャレンジ・CZ
    'navi', 'orb', 'uwanose', 'counter', 'decideTotal', 'kiwamiUp', 'challengeStart', 'sevenFly', 'remain',
    'lastGame', 'reversal777', 'fail', 'czBand', 'czPush', 'ending',
    // 継続チャレンジの 7 の演出
    'sevenRoulette', 'sevenTenpai', 'sevenHeart', 'sevenRain',
    // ステージの切り替え
    'stageChange'
  ];

  // 演出の出る確率（熱さごと・場面ごと）。熱さが高いほど出やすい。
  var RATE = {
    normal:    [0.26, 0.3, 0.6, 1, 1, 1],
    zencho:    [0.57, 0.75, 0.9, 1, 1, 1],
    cz:        [0.55, 0.75, 0.92, 1, 1, 1],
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
    if (['at', 'cz', 'cz_win', 'continue'].indexOf(cue.reveal) >= 0) return true;
    return !!(findEv(events, 'at_start') || findEv(events, 'continue') || findEv(events, 'cz_start'));
  }

  // spin の応答（res）と回す前の public state（before）から ctx を作る
  function context(res, before) {
    res = res || {}; before = before || {};
    var cue = res.cue || {};
    return {
      mode: before.mode || 'normal', stage: before.stage || 'day',
      heat: cue.heat, enemy: cue.enemy, bg: cue.bg, push: cue.push,
      koyaku: res.koyaku, cue: cue, events: res.events || [], navi: res.navi || null,
      kiwami: !!before.kiwami, challenge: before.challenge || null, cz: before.cz || null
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
    this.announce = null; this.theme = null; this.battleHp = null;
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
  var CUTIN_P = [0, 0, 0.06, 0.32, 0.55, 1];   // 熱さごとに、カットインの流れになる割合（通常時の出現 約2〜4%）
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

  // ── HP バトル（前兆の最後の 4G）──────────────────────────
  // 停止ごとに 1 回ずつ攻防（第1停止 = こちらの攻撃、第2停止 = 敵の攻撃、第3停止 = 小役しだい:
  //   レア役 = 会心の一撃 / リプレイ = 回避 / ベル = こちらの攻撃 / ハズレ = 敵の攻撃）。止まらない演出（block: false）。
  // 熱いほどこちらの攻撃は大きく、敵の攻撃は小さい（勝敗の「当てになるが確実ではない」目安）。
  // 1〜3 ゲーム目はどちらも 0 にしない（床: 35% / 25% / 15%）。決着（4 ゲーム目）は全停止後（PUSH があれば押した後）に
  // 勝ち = 敵の HP を 0、負け = こちらの HP を 0。ときどき「瀕死からの逆転」「あと一撃届かず」を混ぜる。
  // HP はゲームをまたぐので ctx.battleHp で受け取り、out.battleHp で返す（画面が台ごとに覚える。決着後は null）。
  var HP_ME = 100, HP_ENEMY = [0, 60, 100, 140], ATK_ENEMY = [0, 0.8, 1, 1.25];
  function hpSnap(hp) { return { me: hp.me, meMax: hp.meMax, enemy: hp.enemy, enemyMax: hp.enemyMax }; }
  function hpStart(ctx) {
    var b = ctx.cue.battle, e = ctx.enemy, p = ctx.battleHp;
    var ok = p && b > 1 && p.strength === e && typeof p.me === 'number' && typeof p.enemy === 'number' && p.me > 0 && p.enemy > 0;
    return ok ? { me: p.me, meMax: p.meMax || HP_ME, enemy: p.enemy, enemyMax: p.enemyMax || HP_ENEMY[e], strength: e }
              : { me: HP_ME, meMax: HP_ME, enemy: HP_ENEMY[e], enemyMax: HP_ENEMY[e], strength: e };
  }
  function hpBattle(out, ctx, hp, rng) {
    var b = ctx.cue.battle, H = ctx.heat, e = ctx.enemy;
    var floorOf = function (max) { return b < 4 ? Math.ceil(max * (0.45 - 0.1 * b)) : 1; };
    var vary = function () { return 0.8 + 0.4 * rng(); };
    var ours = function (mult) { return Math.max(1, Math.round(hp.enemyMax * (0.045 + 0.017 * H) * mult * vary())); };
    var theirs = function (mult) { return Math.max(1, Math.round(hp.meMax * (0.10 - 0.013 * H) * ATK_ENEMY[e] * mult * vary())); };
    function hit(t, target, kind, dmg, extra) {
      var key = target === 'enemy' ? 'enemy' : 'me';
      var from = hpSnap(hp), real = Math.max(0, Math.min(dmg, hp[key] - floorOf(hp[key + 'Max'])));
      hp[key] -= real;
      var st = { type: 'hp', target: target, kind: real === 0 ? 'guard' : kind, dmg: real, from: from, to: hpSnap(hp), enemy: e,
                 color: target === 'enemy' ? (kind === 'crit' ? H : Math.min(H, 3)) : 0, sound: kind === 'crit' ? 'gako' : 'battle_hit' };
      for (var k in extra || {}) st[k] = extra[k];
      add(out, t, st);
    }
    // 決着ゲームのドラマ: 勝ちは「瀕死からの逆転」、負けは「あと一撃届かず」をときどき
    var comeback = b === 4 && ctx.win && rng() < 0.35, nearMiss = b === 4 && !ctx.win && rng() < 0.35;
    hit('stop1', 'enemy', 'attack', nearMiss ? Math.max(1, hp.enemy - 1 - Math.floor(rng() * 4)) : ours(1), nearMiss ? { big: true } : null);
    hit('stop2', 'me', 'enemyAttack', comeback ? Math.max(1, hp.me - Math.ceil(hp.meMax * (0.05 + 0.05 * rng()))) : theirs(1),
        comeback ? { big: true } : null);
    var k = ctx.koyaku;
    if (RARE.indexOf(k) >= 0) hit('stop3', 'enemy', 'crit', ours(2.4));
    else if (k === 'replay') add(out, 'stop3', { type: 'hp', target: 'me', kind: 'dodge', dmg: 0, from: hpSnap(hp), to: hpSnap(hp), enemy: e, color: 0, sound: 'battle_hit' });
    else if (k === 'bell') hit('stop3', 'enemy', 'attack', ours(1));
    else hit('stop3', 'me', 'enemyAttack', theirs(1));
    return { comeback: comeback, nearMiss: nearMiss };
  }
  // 決着の battle finish に HP の最後の一撃を付ける（勝ち = 敵 0、負け = こちら 0）
  function hpFinish(out, hp, drama) {
    out.after.forEach(function (s) {
      if (s.type !== 'battle' || s.phase !== 'finish') return;
      var from = hpSnap(hp), to = hpSnap(hp);
      if (s.result === 'win') { s.dmg = hp.enemy; to.enemy = 0; s.comeback = drama.comeback; }
      else { s.dmg = hp.me; to.me = 0; s.nearMiss = drama.nearMiss; }
      s.from = from; s.to = to;
    });
  }

  // ── 告知 ──────────────────────────────────────────────
  function announceText(ctx, ev) {
    var cue = ctx.cue, atStart = findEv(ev, 'at_start');
    if (cue.reveal === 'continue' || findEv(ev, 'continue')) return '継続！';
    if (cue.reveal === 'cz' || findEv(ev, 'cz_start')) return 'CZ突入！';
    var t = (atStart && atStart.kiwami ? '極 ' : '') + 'AT確定！！';
    if (cue.reveal === 'cz_win') return 'CZ成功！ ' + t;
    if (atStart && atStart.ceiling) return '天井到達！ ' + t;
    return t;
  }
  // 告知の本体（確定演出の並び）。where = 入れるタイミング。style で見せ方を変える
  function revealSteps(text, style, rng) {
    var s = [];
    if (style === 'blackout') s.push({ type: 'blackout', ms: 900, sound: 'blackout', announce: true });
    if (style === 'kyuin') {
      var gako = rng() >= 0.75;
      s.push({ type: 'kyuin', variant: gako ? 'gako' : 'kyuin', sound: gako ? 'gako' : 'kyuin', announce: true });
    }
    s.push({ type: 'rainbow', text: text, sound: text === '継続！' ? 'continue' : 'fanfare', announce: true });
    s.push({ type: 'telop', color: 5, text: text, sound: null, announce: true });
    return s;
  }
  function announceWin(out, ctx, ev, rng) {
    var cue = ctx.cue, mode = ctx.mode;
    var text = announceText(ctx, ev);
    var atStart = findEv(ev, 'at_start');
    var timing;
    if (mode === 'cz' || mode === 'challenge') timing = 'stop3';                   // PUSH の後にその場で告知
    else timing = pickW([['stop3', 35], ['nextLever', 50], ['battle', cue.battle ? 15 : 0]], rng);   // 次ゲームのレバーオン寄り
    out.announce = timing;
    out.timing = timing;
    // フリーズ（極）: レバーが効かなくなる → 暗転 → 逆回転
    if (atStart && atStart.freeze) {
      out.lever.unshift({ type: 'freeze', ms: 3000, reverse: true, sound: 'freeze', announce: true });
      out.announce = timing = 'stop3';
    }
    var hasPush = out.after.some(function (x) { return x.type === 'push' || x.type === 'czPush'; });
    // CZ・継続チャレンジは PUSH を押してから告知する（キュインで先に教えない）
    var style = timing === 'stop3' && (mode === 'cz' || mode === 'challenge')
      ? pickW([['blackout', 30], ['plain', 70]], rng)
      : pickW([['kyuin', 40], ['blackout', 30], ['plain', hasPush ? 30 : 10]], rng);
    // 復活: 継続チャレンジでは使わない（7 が 7 個そろえば継続は見えている）
    var revive = timing !== 'nextLever' && mode !== 'challenge' && !(atStart && atStart.freeze) && rng() < 0.12;
    var steps = revealSteps(text, style, rng);

    // バトルの勝ち（stop3 / battle）: このゲームは勝利（KO・「勝利！」）まで、AT確定・CZ突入と mode の切り替えは次のレバー（2 段階）
    if (cue.battle === 4 && timing !== 'nextLever' && !(atStart && atStart.freeze) && mode !== 'cz' && mode !== 'challenge') {
      add(out, 'after', { type: 'battle', phase: 'finish', result: 'win', enemy: ctx.enemy, color: 0, sound: 'battle_hit',
                          special: timing === 'battle' });
      add(out, 'after', { type: 'telop', color: 5, text: '勝利！', sound: 'fanfare', announce: true });
      out.announce = 'nextLever';
      out.next.push({ type: 'leverSound', tone: 'silent', color: 3, sound: null, announce: true });
      out.next = out.next.concat(revealSteps(text, style === 'kyuin' ? 'kyuin' : style === 'blackout' ? 'blackout' : 'plain', rng));
      return;
    }
    if (timing === 'nextLever') {
      // 後告知: この場は何事もなく（バトルなら負けたように）終わり、次のレバーで復活・告知
      if (cue.battle === 4) add(out, 'after', { type: 'battle', phase: 'finish', result: 'lose', enemy: ctx.enemy, color: 0, sound: 'battle_hit' });
      out.next.push({ type: 'leverSound', tone: 'silent', color: 3, sound: null, announce: true });
      if (cue.battle === 4 || rng() < 0.3) out.next.push({ type: 'revive', sound: 'kyuin', announce: true });
      out.next = out.next.concat(steps);
      return;
    }
    // 第3停止でキュイン → 全停止後に虹。PUSH があるゲームは押した後に告知する（キュインも PUSH の後）
    if (style === 'kyuin' && !revive && !hasPush) { add(out, 'stop3', steps.shift()); }
    if (cue.battle === 4) {
      if (revive) {
        add(out, 'after', { type: 'battle', phase: 'finish', result: 'lose', enemy: ctx.enemy, color: 0, sound: 'battle_hit' });
      } else {
        add(out, 'after', { type: 'battle', phase: 'finish', result: 'win', enemy: ctx.enemy, color: 0, sound: 'battle_hit',
                            special: timing === 'battle' });
      }
    }
    if (revive) {
      if (cue.battle !== 4) add(out, 'after', { type: 'telop', color: 0, text: '……', sound: null });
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
    // ステージの切り替え（レバー・止まらない）: 空の色が流れて 昼 → 夕方 → 夜 → 前兆ステージ（上がる）/ 戻る（下がる）
    if (cue.stageChange === 'up' || cue.stageChange === 'down') {
      add(out, 'lever', { type: 'stageChange', dir: cue.stageChange, from: ctx.stage || 'day', to: cue.stage || 'day',
                          sound: cue.stageChange === 'up' ? 'stepup' : null });
    }
    var hp = null, drama = null;
    if (cue.battle) {
      var b = cue.battle;
      hp = hpStart(ctx);
      add(out, 'lever', { type: 'battle', phase: b === 1 ? 'start' : b === 4 ? 'final' : 'round', round: b, enemy: ctx.enemy,
                          color: 0, sound: 'battle_hit', hp: hpSnap(hp) });
      if (H >= 3) leverExtras(out, H, rng);
      drama = hpBattle(out, ctx, hp, rng);                       // 停止ごとの攻防（チャンス演出の代わり）
    } else {
      // 前兆のステージでは、たまに液晶がざわつく（白）
      var got = chain(out, H, { rate: zencho ? RATE.zencho : RATE.normal, win: ctx.win, push: ctx.push == null, t5: ctx.t5, cutins: true,
                                stage: cue.stage || ctx.stage }, rng);
      if (zencho && got < 0 && rng() < 0.25) add(out, 'lever', { type: 'zenchoAura', color: 0 });
    }
    // 前兆の決着ゲーム: PUSH（色 = cue.push）
    if (ctx.push != null) decisivePush(out, Math.min(ctx.push, H), rng, 'push');
    if (ctx.win) announceWin(out, ctx, ev, rng);
    else if (cue.battle === 4) add(out, 'after', { type: 'battle', phase: 'finish', result: 'lose', enemy: ctx.enemy, color: 0, sound: 'battle_hit' });
    else if (cue.reveal === 'fake') add(out, 'after', { type: 'telop', color: 0, text: '……', sound: null });
    if (hp) {
      if (cue.battle === 4) { hpFinish(out, hp, drama); out.battleHp = null; }
      else out.battleHp = { me: hp.me, meMax: hp.meMax, enemy: hp.enemy, enemyMax: hp.enemyMax, strength: hp.strength, round: cue.battle };
    }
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

  function sceneDecide(out, ctx, ev, rng) {
    var H = ctx.heat;
    if (ctx.navi) add(out, 'lever', { type: 'navi', order: ctx.navi.slice(), sound: 'navi' });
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
    var ups = allEv(ctx.events, 'uwanose');
    if (ups.length) {
      var late = c >= 3 && rng() < 0.25;                                // 後乗せ: 一度「…」に見せてから来る
      add(out, 'stop3', { type: 'orb', phase: 'break', empty: late, color: c, sound: late ? null : 'gako' });
      for (var u = 0; u < ups.length; u++) {
        var g = ups[u].games | 0, look = uwanoseLook(g, ctx.kiwami);
        var where = late ? 'after' : 'stop3';
        if (late && u === 0) add(out, 'after', { type: 'telop', color: c, text: '後乗せ！？', sound: 'telop' });
        add(out, where, { type: 'uwanose', amount: g, size: look.size, color: look.color, shake: look.shake, kiwami: !!ctx.kiwami,
                          late: late, phase: 'decide', sound: g >= 50 ? 'uwanose_big' : 'uwanose_small', announce: true });
        add(out, 'after', { type: 'counter', target: 'decide', add: g });
      }
    } else {
      add(out, 'stop3', { type: 'orb', phase: 'break', empty: true, color: c, text: '…', sound: null });
    }
    var end = findEv(ctx.events, 'decide_end');
    if (end) add(out, 'after', { type: 'decideTotal', total: end.games | 0, sound: 'fanfare', kiwami: !!ctx.kiwami });
  }

  function sceneAt(out, ctx, ev, rng) {
    var H = ctx.heat;
    if (ctx.navi) add(out, 'lever', { type: 'navi', order: ctx.navi.slice(), sound: 'navi' });
    atTeaser(out, ctx, rng);
    var ups = allEv(ctx.events, 'uwanose');
    for (var u = 0; u < ups.length; u++) {
      var g = ups[u].games | 0, look = uwanoseLook(g, ctx.kiwami);
      add(out, 'after', { type: 'uwanose', amount: g, size: look.size, color: look.color, shake: look.shake, kiwami: !!ctx.kiwami,
                          late: false, phase: 'at', cutin: true, sound: g >= 50 ? 'uwanose_big' : 'uwanose_small', announce: true });
    }
    add(out, 'after', { type: 'counter', target: 'at', add: ups.reduce(function (a, e) { return a + (e.games | 0); }, 0) - 1 });
    kiwamiSteps(out, ctx.events, 'chance');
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

  function kiwamiSteps(out, events, reason) {
    allEv(events, 'kiwami_up').forEach(function (e) {
      if (e.reason === reason) out.after.push({ type: 'kiwamiUp', reason: reason, text: '極 昇格！', sound: 'kiwami_up', announce: true });
    });
  }

  function sceneChallenge(out, ctx, ev, rng) {
    var cue = ctx.cue, H = ctx.heat;
    var pre = ctx.challenge || null;
    var seven = findEv(ctx.events, 'seven');
    var gotAfter = seven ? seven.got | 0 : pre ? pre.got | 0 : 0;
    var gotBefore = seven ? gotAfter - (seven.count | 0) : pre ? pre.got | 0 : 0;
    if (ctx.navi) add(out, 'lever', { type: 'navi', order: ctx.navi.slice(), sound: 'navi' });
    var leftBefore = pre && typeof pre.left === 'number' ? pre.left : null;
    // 残りゲーム数のカウンター（毎ゲーム。1G 減らす）
    add(out, 'lever', { type: 'counter', target: 'challenge', gamesLeft: leftBefore != null ? Math.max(0, leftBefore - 1) : null, got: gotBefore });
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
    if (gotBefore + count < 7 && rng() < 0.45) {
      var mystery = final || rng() < 0.42;
      var r = { type: 'sevenRoulette', count: mystery ? null : count, mystery: mystery, sound: 'stepup' };
      if (!mystery && count < 3 && rng() < 0.15) r.gase = count + 1 + Math.floor(rng() * (3 - count));
      add(out, 'lever', r);
    }
    // 7テンパイ（停止ごと）: 止めたリールに 7 が見えていれば枠が光り 7 の影がちらつく（どのリールかは画面が見て決める）
    if (count > 0) ['stop1', 'stop2', 'stop3'].forEach(function (t) { add(out, t, { type: 'sevenTenpai' }); });
    // 7の雨（熱いときだけ・7 が 0 個のゲーム）: 7 が降って「まだまだ！」（数は変わらない）
    if (count === 0 && !final && H >= 3 && rng() < 0.5) add(out, 'stop3', { type: 'sevenRain', color: Math.min(H, 4), text: 'まだまだ！' });
    // 集めた 7 の色 = 熱さ（虹は このゲームで継続するときだけ）
    var sevenColor = cont ? H : Math.min(H, 4);
    if (cue.sevenLine && cont && cont.reversal) {
      // 逆転継続: PUSH → 7-7-7 → 7 が飛ぶ → 虹 → 奇跡の逆転
      decisivePush(out, Math.min(ctx.push != null ? ctx.push : H, H), rng, 'push');
      add(out, 'after', { type: 'reversal777', sound: 'reversal', announce: true });
      if (seven && seven.count > 0) add(out, 'after', { type: 'sevenFly', count: seven.count | 0, got: gotAfter, color: sevenColor, sound: 'seven_get' });
      out.announce = 'stop3';
      out.after.push({ type: 'rainbow', text: '奇跡の逆転！', sound: 'continue', announce: true });
      kiwamiSteps(out, ctx.events, 'reversal');
      return;
    }
    if (seven && seven.count > 0) add(out, 'after', { type: 'sevenFly', count: seven.count | 0, got: gotAfter, color: sevenColor, sound: 'seven_get' });
    if (ctx.push != null) decisivePush(out, Math.min(ctx.push, H), rng, 'push');
    if (ctx.win) {
      announceWin(out, ctx, ev, rng);
      kiwamiSteps(out, ctx.events, 'reversal');
    } else if (cue.reveal === 'end') {
      add(out, 'after', { type: 'fail', kind: 'challenge', remain: Math.max(0, 7 - gotAfter), text: 'あと' + Math.max(0, 7 - gotAfter) + '個…', sound: 'at_end' });
    } else if (ctx.push == null && gotAfter < 7 && 7 - gotAfter <= 2 && seven && seven.count > 0) {
      add(out, 'after', { type: 'remain', n: 7 - gotAfter, gamesLeft: leftBefore != null ? leftBefore - 1 : null, sound: 'telop' });
    }
  }

  // ── 入口 ──────────────────────────────────────────────
  function build(ctx, rng) {
    rng = rng || Math.random;
    ctx = ctx || {};
    var cue = ctx.cue || {};
    var events = Array.isArray(ctx.events) ? ctx.events : [];
    var c = {
      mode: ['normal', 'zencho', 'cz', 'decide', 'at', 'challenge'].indexOf(ctx.mode) >= 0 ? ctx.mode : 'normal',
      stage: ctx.stage || cue.stage || 'day',
      heat: clampHeat(ctx.heat != null ? ctx.heat : cue.heat),
      enemy: Math.max(1, Math.min(3, (ctx.enemy != null ? ctx.enemy : cue.enemy) | 0 || 1)),
      bg: ctx.bg != null ? ctx.bg : cue.bg,
      push: ctx.push != null ? clampHeat(ctx.push) : cue.push != null ? clampHeat(cue.push) : null,
      koyaku: ctx.koyaku || 'miss', cue: cue, events: events,
      navi: Array.isArray(ctx.navi) ? ctx.navi : null, kiwami: !!ctx.kiwami,
      win: typeof ctx.win === 'boolean' ? ctx.win : winOf(cue, events),
      challenge: ctx.challenge || null, cz: ctx.cz || null, battleHp: ctx.battleHp || null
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
    else sceneNormal(out, c, events, rng);
    if (c.kiwami && out.theme !== 'kiwami') out.theme = 'kiwami';

    // AT 中以外で AT が始まった（天井など、上で告知していない当選）
    if (c.win && !out.announce) announceWin(out, c, events, rng);
    // レア小役の違和感（停止音・枠の光・ランプ）
    if (RARE.indexOf(c.koyaku) >= 0 && c.mode !== 'challenge') {
      out.stop1.unshift({ type: 'rareSign', koyaku: c.koyaku, sound: 'reel_stop_special', lamp: c.koyaku === 'chance' ? 'blink' : 'glow' });
    }
    if (findEv(events, 'ending')) out.after.push({ type: 'ending', text: 'ENDING', sound: 'ending' });
    setBlock(out);
    return out;
  }

  function t5Text(cue, events) {
    if (cue.reveal === 'continue' || findEv(events, 'continue')) return '継続確定！！';
    if (cue.reveal === 'cz' || findEv(events, 'cz_start')) return 'CZ確定！！';
    return 'AT確定！！';
  }

  // block = リール（停止）を待たせるか。lever / stop1〜3 では reelDelay・reelHold・freeze だけが待たせ、
  // ほかは停止と並行して再生する。after / next（全停止後・次のレバー）は順番に見せるので待たせる（counter・leverSound を除く）
  var BLOCK_REEL = ['reelDelay', 'reelHold', 'freeze', 'cutin', 'sevenRoulette'];
  var NOBLOCK_AFTER = ['counter', 'leverSound'];
  function setBlock(out) {
    TIMINGS.concat(['next']).forEach(function (t) {
      out[t].forEach(function (s) {
        s.block = t === 'after' || t === 'next' ? NOBLOCK_AFTER.indexOf(s.type) < 0 : BLOCK_REEL.indexOf(s.type) >= 0;
      });
    });
  }

  // 1ゲームで何か演出が出るか（頻度の確認・オートの待ち時間の判断に使う）。next は次のゲームの分なので数えない
  function hasAny(sc) {
    for (var i = 0; i < TIMINGS.length; i++) if (sc[TIMINGS[i]].length) return true;
    return false;
  }

  return { build: build, winOf: winOf, context: context, hasAny: hasAny, uwanoseLook: uwanoseLook,
           TYPES: TYPES, CONFIRM: CONFIRM, BLOCK_REEL: BLOCK_REEL, TIMINGS: TIMINGS, COLOR_NAMES: COLOR_NAMES, RATE: RATE };
});

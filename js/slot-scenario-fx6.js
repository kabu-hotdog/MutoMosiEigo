// 演出シナリオの追加・第6弾（仕様 §15: 15-A 勉強・模試テーマ / 15-B ユーザー提案）。純粋関数・UMD・DOM なし。
// js/slot-scenario.js の build で FX5 の後に decorate(out, c, rng, h) が呼ばれ、抽選ゾーン（通常時・前兆・CZ・引き戻し）のゲームに足す。
// rng は画面の演出用の乱数（結果の乱数は使わない＝結果は変えない）。規則は fx4 / fx5 と同じ:
//   - 色は熱さ以下（announce: true の確定だけ例外）。確定（虹）は当たり（このゲームで告知する当選）のときだけ・告知の手前・1 ゲームに 1 つまで（fx4/fx5 と合わせて）。
//   - 何も出ないゲームには足さない（h.hasAny）。空気は fx4/fx5 の空気がない時だけ、熱い演出は fx4/fx5 の熱い演出がない時だけ（1 つずつまで）。
//   - 金以上の大事なものは hold（見せ終わるまで停止できない）。停止のタイミングに出すのは熱さ 3 以上だけ（それ以外は lever で予約し、画面が停止に合わせて見せる）。
//   - 回転ボタン（spinButtons）は押し順ベル（小役 bell・ナビ）のゲームには出さない。夜食・流れ星は夜ステージだけ。
//   - ホール速報（§15-A #19）は他の人の本当の情報なのでシナリオには入れない（js/slot-stage-fx6.js が SlotLive の変化で出す）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotScenarioFx6 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var PREV_AIR = ['avatarAct', 'bgProp', 'coinSound', 'avatarJump', 'reelShadow', 'weather', 'pencil', 'chalk',
                  'lcdNoise', 'avatarFace', 'reelFlicker', 'humming', 'eraserBits'];
  var PREV_HOT = ['herd', 'lcdCrack', 'gimmickDrop', 'reelRespin', 'treasure', 'spectators', 'phoneNotif', 'testReturn', 'specialBgm',
                  'vibrate', 'petals', 'timeSignal', 'mobTalk', 'expectMeter', 'examStage', 'passBoard', 'stickyNote', 'cameraZoom',
                  'omenCard', 'lightning', 'stamp', 'stopMerge'];
  var PREV_CONFIRM = ['timeStop', 'leverFly', 'cabinetFlip', 'allSeven'];
  var REVEAL = ['freeze', 'blackout', 'kyuin', 'revive', 'rainbow'];
  var ON_STOP = ['fake777', 'avatarLine'];
  var AIR_P = [0.18, 0.22, 0.22, 0.12, 0.08, 0.05];
  var HOT_P = [0, 0.08, 0.15, 0.35, 0.45, 0.5];
  var CONFIRM_P = 0.15;

  function pickW(rows, rng) {
    var t = 0, i;
    for (i = 0; i < rows.length; i++) t += rows[i][1];
    if (t <= 0) return null;
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1] && rows[i][1] > 0) return rows[i][0]; r -= rows[i][1]; }
    return null;
  }
  function all(out) { return ['lever', 'stop1', 'stop2', 'stop3', 'after', 'next'].reduce(function (a, t) { return a.concat(out[t]); }, []); }
  function has(out, types) { return all(out).some(function (s) { return types.indexOf(s.type) >= 0; }); }
  function anyConfirm(out) {
    return all(out).some(function (s) {
      return PREV_CONFIRM.indexOf(s.type) >= 0 || (s.announce && s.color === 5 && ['testReturn', 'passBoard', 'stamp', 'expectMeter'].indexOf(s.type) >= 0) ||
             (s.announce && CONF[s.type]);
    });
  }
  function isReveal(s) { return REVEAL.indexOf(s.type) >= 0; }
  // 止まった瞬間にリールが化ける確定（偽の 7 揃い・アバター揃い）は、同じゲームの after で告知するときだけ（後告知 = next では出さない）
  function onStopOk(out, type) { return ON_STOP.indexOf(type) < 0 || !out.next.some(isReveal); }
  function beforeReveal(out, st) {
    var where = out.next.some(isReveal) ? 'next' : out.after.some(isReveal) ? 'after' : null;
    if (!where) return false;
    var list = out[where], i = 0;
    while (i < list.length && !isReveal(list[i])) i++;
    list.splice(i, 0, st);
    return true;
  }
  function night(c) { return c.stage === 'night' || (c.cue && c.cue.stage === 'night'); }
  function noBell(c) { return c.koyaku !== 'bell' && !c.navi; }

  // ── 空気（白〜緑） ──
  var AIR = {
    // A1 シャーペンの芯が折れる（白・n 本目の停止の瞬間）
    leadBreak: [function () { return 2; }, function (c, rng) { return { type: 'leadBreak', reel: 1 + Math.floor(rng() * 3), color: 0 }; }],
    // A2 黒板消し（白・消し跡に一瞬「7」が見えたら青）
    eraser: [function () { return 2; }, function (c, rng) { var t = c.heat >= 1 && rng() < 0.5; return { type: 'eraser', trace: t, color: t ? 1 : 0 }; }],
    // A3 鉛筆が転がる（白・芯が上で止まれば緑）
    pencilRoll: [function () { return 2; }, function (c, rng) { var up = c.heat >= 2 && rng() < 0.5; return { type: 'pencilRoll', up: up, color: up ? 2 : 0 }; }],
    // A4 夜食（青・夜ステージだけ）
    nightSnack: [function (H, c) { return H >= 1 && night(c) ? 2 : 0; }, function () { return { type: 'nightSnack', color: 1 }; }],
    // A7 差し入れ（緑・ホールの他の人のアバター）
    snack: [function (H) { return H >= 2 ? 1.5 : 0; }, function () { return { type: 'snack', color: 2 }; }]
  };

  // ── 熱い（青〜金）。金以上の大事なものは hold ──
  var HOT = {
    // A5 単語カード（青〜赤: 難しい単語ほど熱い）
    wordCard: [function (H) { return H >= 1 ? 2 : 0; }, function (out, c, rng, h) {
      var col = Math.max(1, Math.min(3, c.heat)); if (col > 1 && rng() < 0.35) col--;
      h.add(out, 'lever', { type: 'wordCard', level: col, color: col });
    }],
    // A6 蛍光ペン（黄 = 青・緑 = 緑・ピンク = 赤。止めたリールに線。停止に合わせて画面が引く）
    highlighter: [function (H) { return H >= 1 ? 2 : 0; }, function (out, c, rng, h) {
      var col = Math.max(1, Math.min(3, c.heat)); if (col > 1 && rng() < 0.35) col--;
      h.add(out, 'lever', { type: 'highlighter', ink: ['', 'yellow', 'green', 'pink'][col], color: col });
    }],
    // A8 パラパラ漫画（ゴールまで走りきれば赤・途中で止まれば緑）
    flipbook: [function (H) { return H >= 2 ? 2 : 0; }, function (out, c, rng, h) {
      var goal = c.heat >= 3 && rng() < 0.7; h.add(out, 'lever', { type: 'flipbook', goal: goal, color: goal ? 3 : 2 });
    }],
    // A9 ポモドーロタイマー（赤〜金: 早く鳴るほど熱い。金は hold）
    pomodoro: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6;
      h.add(out, 'lever', { type: 'pomodoro', ringAt: gold ? 20 : 5 + Math.floor(rng() * 8), color: gold ? 4 : 3, hold: gold });
    }],
    // A10 黒板の数式（答え 7 → 77 = 赤・777 = 金 hold）
    mathBoard: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6;
      h.add(out, 'lever', { type: 'mathBoard', answer: gold ? 777 : rng() < 0.5 ? 77 : 7, color: gold ? 4 : 3, hold: gold });
    }],
    // A11 模試の判定（E・D = 緑・C・B = 赤・A = 金 hold。S は確定 = confirm）
    mockGrade: [function (H) { return H >= 2 ? 2 : 0; }, function (out, c, rng, h) {
      var col = Math.min(c.heat, 4), g = col >= 4 && rng() < 0.6 ? 'A' : col >= 3 ? (rng() < 0.5 ? 'B' : 'C') : (rng() < 0.5 ? 'D' : 'E');
      var gc = g === 'A' ? 4 : g === 'B' || g === 'C' ? 3 : 2;
      h.add(out, 'after', { type: 'mockGrade', grade: g, color: gc });
    }],
    // A12 問題用紙が配られる（問題番号の色 = 赤・金 hold）
    examPaper: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6; h.add(out, 'lever', { type: 'examPaper', color: gold ? 4 : 3, hold: gold });
    }],
    // A13 「そこまで！」（金・第3停止で試験終了のベル。最後のリールは見せ終わるまで止まらない）
    sokomade: [function (H) { return H >= 4 ? 1.5 : 0; }, function (out, c, rng, h) { h.add(out, 'stop3', { type: 'sokomade', color: 4, hold: true }); }],
    // A14 流れ星（夜ステージだけ。1 つ = 赤・2 つ = 金 hold）
    shootingStars: [function (H, c) { return H >= 3 && night(c) ? 2.5 : 0; }, function (out, c, rng, h) {
      var two = c.heat >= 4 && rng() < 0.6; h.add(out, 'lever', { type: 'shootingStars', n: two ? 2 : 1, color: two ? 4 : 3, hold: two });
    }],
    // A15 合格祈願のお守り（金 hold）
    omamori: [function (H) { return H >= 4 ? 1.5 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'omamori', color: 4, hold: true }); }],
    // A16 赤ペンの丸付け（金: 停止ごとに ○ → ○○○。最後が花丸なら確定 = confirm）
    redPen: [function (H) { return H >= 4 ? 1.5 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'redPen', marks: ['o', 'o', 'o'], color: 4 }); }],
    // A20 ざわめき（「ざわ…」が多いほど熱い: 赤 / 金 hold）
    zawa: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6; h.add(out, 'lever', { type: 'zawa', n: gold ? 14 : 5 + Math.floor(rng() * 4), color: gold ? 4 : 3, hold: gold });
    }],
    // B1 意外な場所の数字（震える = 青・色が変わる = 緑・桁が回る = 赤・777 = 金 hold。虹は確定 = confirm）
    numberFx: [function (H) { return H >= 1 ? 2 : 0; }, function (out, c, rng, h) {
      var col = Math.min(c.heat, 4), k = col >= 4 && rng() < 0.6 ? 'seven' : col >= 3 && rng() < 0.6 ? 'roll' : col >= 2 && rng() < 0.6 ? 'tint' : 'shake';
      var kc = { shake: 1, tint: 2, roll: 3, seven: 4 }[k];
      h.add(out, 'lever', { type: 'numberFx', kind: k, target: ['medals', 'net', 'games', 'points'][Math.floor(rng() * 4)], color: kc, hold: k === 'seven' });
    }],
    // B2 通知が鳴り止まない（赤〜金。終わるまで停止不可。999 は確定 = confirm）
    notifFlood: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6; h.add(out, 'lever', { type: 'notifFlood', n: gold ? 160 : 100 + Math.floor(rng() * 30), color: gold ? 4 : 3, hold: true });
    }],
    // B3 回転ボタン（金・激アツ）: リールが回らず停止ボタンが「回転」に。押し順ベル（小役 bell・ナビ）では出さない
    spinButtons: [function (H, c) { return H >= 4 && noBell(c) ? 1.5 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'spinButtons', color: 4 }); }],
    // B4 影が突き破る（金 hold。虹は確定 = confirm）
    shadowBreak: [function (H) { return H >= 4 ? 1.5 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'shadowBreak', color: 4, hold: true }); }],
  };

  // ── 確定（当たりのときだけ・告知の手前） ──
  var CONF = {
    mockGrade: [2, function () { return { type: 'mockGrade', grade: 'S', color: 5, announce: true }; }],          // A11 S 判定
    redPen: [2, function () { return { type: 'redPen', marks: ['o', 'o', 'hana'], color: 5, announce: true }; }],   // A16 花丸
    perfectPapers: [2, function () { return { type: 'perfectPapers', color: 5, sound: 'kyuin', announce: true }; }], // A17 満点の答案が舞う
    ovation: [2, function () { return { type: 'ovation', color: 5, announce: true }; }],                             // A18 スタンディングオベーション
    numberFx: [2, function (c, rng) { return { type: 'numberFx', kind: 'rainbow', target: ['medals', 'net', 'games', 'points'][Math.floor(rng() * 4)], color: 5, announce: true }; }],   // B1 虹
    notifFlood: [2, function () { return { type: 'notifFlood', n: 999, color: 5, announce: true }; }],              // B2 999
    shadowBreak: [2, function () { return { type: 'shadowBreak', color: 5, announce: true }; }],                    // B4 虹
    fake777: [2, function (c) { return c.mode === 'normal' ? { type: 'fake777', color: 5, sound: 'kyuin', announce: true } : null; }],   // B5 偽の 7 揃い（通常時）
    avatarLine: [2, function () { return { type: 'avatarLine', color: 5, sound: 'kyuin', announce: true }; }],      // B6 プレイヤーの図柄揃い
  };
  var ALWAYS_CONFIRM = ['perfectPapers', 'ovation', 'fake777', 'avatarLine'];

  function rows(table, H, c) { return Object.keys(table).map(function (k) { return [k, table[k][0](H, c)]; }); }

  function decorate(out, c, rng, h) {
    var lottery = ['normal', 'cz', 'hikimodoshi'].indexOf(c.mode) >= 0;
    if (!lottery || (c.cue && c.cue.battle)) return;   // バトル中はバトルが主役
    if (!h.hasAny(out)) return;                        // 演出の頻度は変えない
    var H = c.heat;
    if (!has(out, PREV_AIR) && rng() < AIR_P[H]) { var a = pickW(rows(AIR, H, c), rng); if (a) h.add(out, 'lever', AIR[a][1](c, rng)); }
    if (!has(out, PREV_HOT) && rng() < HOT_P[H]) {
      var k = pickW(rows(HOT, H, c), rng);
      if (k) HOT[k][1](out, c, rng, h);
    }
    if (c.win && !anyConfirm(out) && rng() < CONFIRM_P) {
      var f = pickW(Object.keys(CONF).map(function (x) { return [x, onStopOk(out, x) ? CONF[x][0] : 0]; }), rng), st = f && CONF[f][1](c, rng);
      if (st) beforeReveal(out, st);
    }
  }

  var TYPES = Object.keys(AIR).concat(Object.keys(HOT), ALWAYS_CONFIRM);
  return { decorate: decorate, TYPES: TYPES, CONFIRM: ALWAYS_CONFIRM.slice(), AIR: Object.keys(AIR), HOT: Object.keys(HOT),
           CONF_KINDS: Object.keys(CONF) };
});

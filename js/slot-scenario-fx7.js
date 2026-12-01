// 演出シナリオの追加・第7弾（仕様 §16: 学校行事・台の外の演出 18 種）。純粋関数・UMD・DOM なし。
// js/slot-scenario.js の build で FX6 の後に decorate(out, c, rng, h) が呼ばれ、抽選ゾーン（通常時・前兆・CZ・引き戻し）のゲームに足す。
// rng は画面の演出用の乱数（結果の乱数は使わない＝結果は変えない）。規則は fx4〜fx6 と同じ:
//   - 色は熱さ以下（announce: true の確定だけ例外）。確定（虹）は当たりのときだけ・告知の手前・1 ゲームに 1 つまで（ほかの弾と合わせて）。
//   - 何も出ないゲームには足さない（h.hasAny）。空気・熱い演出は、それまでの弾の空気・熱い演出がない時だけ（1 つずつまで）。
//   - 金以上の大事なものは hold（見せ終わるまで停止できない）。停止ごとに進む演出（リレー・看板）は lever で予約し、画面が停止に合わせて見せる。
//   - 台の外の演出（ヘッダーのアバター・タブの題名・カーソル・ページ全体の虹）は画面が必ず元に戻す（値や保存したものには触れない）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotScenarioFx7 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var PREV_AIR = ['avatarAct', 'bgProp', 'coinSound', 'avatarJump', 'reelShadow', 'weather', 'pencil', 'chalk',
                  'lcdNoise', 'avatarFace', 'reelFlicker', 'humming', 'eraserBits',
                  'leadBreak', 'eraser', 'pencilRoll', 'nightSnack', 'snack'];
  var PREV_HOT = ['herd', 'lcdCrack', 'gimmickDrop', 'reelRespin', 'treasure', 'spectators', 'phoneNotif', 'testReturn', 'specialBgm',
                  'vibrate', 'petals', 'timeSignal', 'mobTalk', 'expectMeter', 'examStage', 'passBoard', 'stickyNote', 'cameraZoom',
                  'omenCard', 'lightning', 'stamp', 'stopMerge',
                  'wordCard', 'highlighter', 'flipbook', 'pomodoro', 'mathBoard', 'mockGrade', 'examPaper', 'sokomade', 'shootingStars',
                  'omamori', 'redPen', 'zawa', 'numberFx', 'notifFlood', 'spinButtons', 'shadowBreak'];
  var ALWAYS_PREV = ['timeStop', 'leverFly', 'cabinetFlip', 'allSeven', 'perfectPapers', 'ovation', 'fake777', 'avatarLine'];
  var MIXED_PREV = ['testReturn', 'passBoard', 'stamp', 'expectMeter', 'mockGrade', 'redPen', 'numberFx', 'notifFlood', 'shadowBreak'];
  var REVEAL = ['freeze', 'blackout', 'kyuin', 'revive', 'rainbow'];
  var AIR_P = [0.2, 0.25, 0.25, 0.15, 0.1, 0.05];
  var HOT_P = [0, 0.1, 0.2, 0.4, 0.5, 0.55];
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
      return ALWAYS_PREV.indexOf(s.type) >= 0 || ALWAYS.indexOf(s.type) >= 0 ||
             (s.announce && s.color === 5 && (MIXED_PREV.indexOf(s.type) >= 0 || !!CONF[s.type]));
    });
  }
  function isReveal(s) { return REVEAL.indexOf(s.type) >= 0; }
  function beforeReveal(out, st) {
    var where = out.next.some(isReveal) ? 'next' : out.after.some(isReveal) ? 'after' : null;
    if (!where) return false;
    var list = out[where], i = 0;
    while (i < list.length && !isReveal(list[i])) i++;
    list.splice(i, 0, st);
    return true;
  }
  function night(c) { return c.stage === 'night' || (c.cue && c.cue.stage === 'night'); }

  // ── 空気（白〜緑） ──
  var AIR = {
    // 1 ペン回し（白・決まれば青）
    penSpin: [function () { return 2; }, function (c, rng) { var ok = c.heat >= 1 && rng() < 0.5; return { type: 'penSpin', success: ok, color: ok ? 1 : 0 }; }],
    // 2 ヘッダーのアバターがウインク（白〜青・台の外）
    headerWink: [function () { return 1.5; }, function (c, rng) { var two = c.heat >= 1 && rng() < 0.5; return { type: 'headerWink', n: two ? 2 : 1, color: two ? 1 : 0 }; }],
    // 3 窓の外の天気（雨 = 白 → 日が差せば緑）
    windowWeather: [function () { return 2; }, function (c, rng) { var sun = c.heat >= 2 && rng() < 0.5; return { type: 'windowWeather', sun: sun, color: sun ? 2 : 0 }; }],
    // 4 校内放送（白・自分の名前で呼ばれたら緑）
    announcement: [function () { return 1.5; }, function (c, rng) { var me = c.heat >= 2 && rng() < 0.5; return { type: 'announcement', me: me, color: me ? 2 : 0 }; }]
  };

  // ── 熱い（青〜金）。金以上の大事なものは hold ──
  var HOT = {
    // 5 マグネット（数で熱さ: 1 青・2 緑・3 赤）
    magnets: [function (H) { return H >= 1 ? 2 : 0; }, function (out, c, rng, h) {
      var col = Math.max(1, Math.min(3, c.heat)); if (col > 1 && rng() < 0.35) col--;
      h.add(out, 'lever', { type: 'magnets', n: col, color: col });
    }],
    // 6 カプセルトイ（カプセルの色: 緑・赤）
    capsule: [function (H) { return H >= 2 ? 2 : 0; }, function (out, c, rng, h) { var red = c.heat >= 3 && rng() < 0.6; h.add(out, 'lever', { type: 'capsule', color: red ? 3 : 2 }); }],
    // 7 当たり付き自販機（青 = はずれ・777 で「もう1本！」= 金 hold）
    vending: [function (H) { return H >= 1 ? 2 : 0; }, function (out, c, rng, h) {
      var win = c.heat >= 4 && rng() < 0.6;
      h.add(out, 'lever', { type: 'vending', hit: win, color: win ? 4 : Math.min(c.heat, 2) || 1, hold: win });
    }],
    // 8 玉入れ（赤・入った数）
    tamaire: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'tamaire', n: 3 + Math.floor(rng() * 5), color: 3 }); }],
    // 9 ブラウザのタブの題名（「！！！」= 赤・7️⃣7️⃣7️⃣ = 金 hold）。台の外・すぐ戻す
    tabTitle: [function (H) { return H >= 3 ? 1.5 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6; h.add(out, 'lever', { type: 'tabTitle', seven: gold, color: gold ? 4 : 3, hold: gold });
    }],
    // 10 試験の残り時間（5 分・1 分 = 赤・10 秒 = 金 hold）
    examTimer: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6;
      h.add(out, 'lever', { type: 'examTimer', to: gold ? '10s' : rng() < 0.5 ? '1m' : '5m', color: gold ? 4 : 3, hold: gold });
    }],
    // 11 リレーのバトン（停止ごとに渡る。途中まで = 赤・アンカーまで = 金）
    relay: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var gold = c.heat >= 4 && rng() < 0.6; h.add(out, 'lever', { type: 'relay', legs: gold ? 3 : 2, color: gold ? 4 : 3 });
    }],
    // 12 文化祭の看板（停止ごとに塗られる。途中 = 緑 / 赤・完成 = 金）
    festivalSign: [function (H) { return H >= 2 ? 2 : 0; }, function (out, c, rng, h) {
      var col = Math.min(c.heat, 4), done = col >= 4 && rng() < 0.6;
      h.add(out, 'lever', { type: 'festivalSign', parts: done ? 3 : col >= 3 ? 2 : 1, color: done ? 4 : Math.min(col, 3) });
    }],
    // 13 マウスカーソル（金・ゲームの間だけ ⚡・台の外・必ず戻す）
    cursor: [function (H) { return H >= 4 ? 1.2 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'cursorBolt', color: 4 }); }],
    // 14 家庭訪問（金 hold）
    homeVisit: [function (H) { return H >= 4 ? 1.2 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'homeVisit', color: 4, hold: true }); }],
    // 15 卒業証書（金 hold）
    diploma: [function (H) { return H >= 4 ? 1.2 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'diploma', color: 4, hold: true }); }],
    // 16 校舎の窓（夜だけ・金 hold。「AT」の文字は確定 = confirm）
    schoolWindows: [function (H, c) { return H >= 4 && night(c) ? 1.5 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'schoolWindows', letters: false, color: 4, hold: true }); }]
  };

  // ── 確定（当たりのときだけ・告知の手前） ──
  var CONF = {
    schoolWindows: [2, function () { return { type: 'schoolWindows', letters: true, color: 5, announce: true }; }],     // 16 窓に「AT」
    textbookReels: [2, function () { return { type: 'textbookReels', color: 5, sound: 'kyuin', announce: true }; }], // 19 教科書のリール
    pageRainbow: [2, function () { return { type: 'pageRainbow', color: 5, sound: 'kyuin', announce: true }; }]      // 20 ページ全体が虹色
  };
  var ALWAYS = ['textbookReels', 'pageRainbow'];

  function rows(table, H, c) { return Object.keys(table).map(function (k) { return [k, table[k][0](H, c)]; }); }

  function decorate(out, c, rng, h) {
    var lottery = ['normal', 'cz', 'hikimodoshi'].indexOf(c.mode) >= 0;
    if (!lottery || (c.cue && c.cue.battle)) return;   // バトル中はバトルが主役
    if (!h.hasAny(out)) return;                        // 演出の頻度は変えない
    var H = c.heat;
    if (!has(out, PREV_AIR) && rng() < AIR_P[H]) { var a = pickW(rows(AIR, H, c), rng); if (a) h.add(out, 'lever', AIR[a][1](c, rng)); }
    if (!has(out, PREV_HOT) && rng() < HOT_P[H]) { var k = pickW(rows(HOT, H, c), rng); if (k) HOT[k][1](out, c, rng, h); }
    if (c.win && !anyConfirm(out) && rng() < CONFIRM_P) {
      var f = pickW(Object.keys(CONF).map(function (x) { return [x, CONF[x][0]]; }), rng);
      beforeReveal(out, CONF[f][1](c, rng));
    }
  }

  var TYPES = Object.keys(AIR).concat(['magnets', 'capsule', 'vending', 'tamaire', 'tabTitle', 'examTimer', 'relay', 'festivalSign',
    'cursorBolt', 'homeVisit', 'diploma', 'schoolWindows'], ALWAYS);
  return { decorate: decorate, TYPES: TYPES, CONFIRM: ALWAYS.slice(), AIR: Object.keys(AIR),
           HOT: ['magnets', 'capsule', 'vending', 'tamaire', 'tabTitle', 'examTimer', 'relay', 'festivalSign', 'cursorBolt', 'homeVisit', 'diploma', 'schoolWindows'],
           CONF_KINDS: Object.keys(CONF) };
});

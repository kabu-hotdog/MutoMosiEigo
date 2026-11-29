// 演出シナリオの追加・第5弾（仕様 11・12・13）。純粋関数・UMD・DOM なし。
// js/slot-scenario.js の build で FX4 の後に decorate(out, c, rng, h) が呼ばれ、抽選ゾーン（通常時・前兆・CZ・引き戻し）のゲームに足す。
// rng は画面の演出用の乱数（ゲームの結果の乱数は使わない＝結果は変えない）。
// 規則（slot-scenario.js / fx4 と同じ）:
//   - 色は熱さ以下（announce: true の確定演出だけが例外）。確定（虹）は当たり（このゲームで告知する当選）のときだけ・告知の手前。
//   - 説明の文字は出さない。バトル中・AT 中・継続チャレンジ・決定フェーズには出さない。
//   - 演出の頻度は変えない: 何も出ないゲームには足さない（h.hasAny）。熱さ 3 以上のゲームは必ず何か出ているので、熱い演出は熱さに正直。
//   - 1 ゲームに「空気」（白〜青）1 つ・「熱い」（青〜金）1 つ・「小さな演出」（§13 の白〜緑）1 つまで。
//     fx4 の空気がある時は空気を足さない・fx4 の熱い演出がある時は熱い演出を足さない・確定は fx4 と合わせて 1 つまで。
//   - lever / stop では待たせない。ただし大事な演出（金以上）は hold: true で見せ終わるまで停止できない（setBlock）。
//   - 停止ボタンの合体（stopMerge）は押し順ベル（小役 bell・ナビあり）のゲームには出さない。全部7（allSeven）は見た目だけ（出目は本当の結果）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotScenarioFx5 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var FX4_AIR = ['avatarAct', 'bgProp', 'coinSound', 'avatarJump', 'reelShadow', 'weather', 'pencil', 'chalk'];
  var FX4_HOT = ['herd', 'lcdCrack', 'gimmickDrop', 'reelRespin', 'treasure', 'spectators', 'phoneNotif', 'testReturn', 'specialBgm'];
  var REVEAL = ['freeze', 'blackout', 'kyuin', 'revive', 'rainbow'];
  var ON_STOP = ['allSeven'];
  var AIR_P = [0.15, 0.2, 0.2, 0.12, 0.08, 0.05];   // 何か出ているゲームに空気を足す割合（熱さごと）
  var HOT_P = [0, 0.06, 0.12, 0.3, 0.4, 0.45];       // 熱い演出（熱さ 3 以上は必ず何か出ている）
  var CONFIRM_P = 0.12;                               // 当たりの告知の手前の確定演出
  var SMALL_P = 0.5;                                  // §13 小さな演出（何か出ている通常時のゲームの半分 = 通常時の 2 割前後）

  function pickW(rows, rng) {
    var t = 0, i;
    for (i = 0; i < rows.length; i++) t += rows[i][1];
    if (t <= 0) return null;
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1] && rows[i][1] > 0) return rows[i][0]; r -= rows[i][1]; }
    return null;
  }
  function has(out, types) {
    return ['lever', 'stop1', 'stop2', 'stop3', 'after', 'next'].some(function (t) { return out[t].some(function (s) { return types.indexOf(s.type) >= 0; }); });
  }
  function isReveal(s) { return REVEAL.indexOf(s.type) >= 0; }
  // 告知の手前に入れる（after か next）。入れる場所がなければ false
  // 止まった瞬間にリールが化ける確定（全部7など）は、同じゲームの after で告知するときだけ（後告知 = next では出さない）
  function onStopOk(out, type) { return ON_STOP.indexOf(type) < 0 || !out.next.some(isReveal); }
  function beforeReveal(out, st) {
    var where = out.next.some(isReveal) ? 'next' : out.after.some(isReveal) ? 'after' : null;
    if (!where) return false;
    var list = out[where], i = 0;
    while (i < list.length && !isReveal(list[i])) i++;
    list.splice(i, 0, st);
    return true;
  }

  // ── 空気（白〜青）: { type: [重み(H), 作る(c, rng)] } ──
  var AIR = {
    // §11-1 液晶ノイズ（白）
    lcdNoise: [function () { return 2; }, function () { return { type: 'lcdNoise', color: 0 }; }],
    // §11-2 アバターの表情（にっこり = 白・真顔 = 青）
    avatarFace: [function () { return 2; }, function (c, rng) { var s = c.heat >= 1 && rng() < 0.5; return { type: 'avatarFace', face: s ? 'serious' : 'smile', color: s ? 1 : 0 }; }],
    // §12-1 リールの照明のちらつき（白）
    reelFlicker: [function () { return 2; }, function () { return { type: 'reelFlicker', color: 0 }; }],
    // §12-2 鼻歌（♪ 1 つ = 白・2 つ = 青）
    humming: [function () { return 2; }, function (c, rng) { var two = c.heat >= 1 && rng() < 0.5; return { type: 'humming', n: two ? 2 : 1, color: two ? 1 : 0 }; }],
    // §12-3 消しゴムのカス（青）
    eraserBits: [function (H) { return H >= 1 ? 2 : 0; }, function () { return { type: 'eraserBits', color: 1 }; }],
  };

  // ── 熱い（青〜金）: { type: [重み(H, c), 足す(out, c, rng, h)] }。金以上の大事なものは hold ──
  var HOT = {
    // §11-3 スマホの振動（短い = 青・長い = 赤）。対応端末で、ユーザーが押した停止だけ（オートでは鳴らさない・ミュート中は鳴らさない）
    vibrate: [function (H) { return H >= 1 ? 2 : 0; }, function (out, c, rng, h) { var long = c.heat >= 3 && rng() < 0.6; h.add(out, 'lever', { type: 'vibrate', long: long, color: long ? 3 : 1 }); }],
    // §11-4 花びら（緑・多いと赤・吹雪で金）
    petals: [function (H) { return H >= 2 ? 2 : 0; }, function (out, c, rng, h) {
      var col = Math.min(c.heat, 4), pc = col >= 4 && rng() < 0.6 ? 4 : col >= 3 && rng() < 0.6 ? 3 : 2;
      h.add(out, 'lever', { type: 'petals', n: [0, 0, 8, 16, 40][pc], color: pc });
    }],
    // §11-5 時報（チャイム 1 回 = 緑・3 回 = 赤）
    timeSignal: [function (H) { return H >= 2 ? 2 : 0; }, function (out, c, rng, h) {
      var tc = c.heat >= 3 && rng() < 0.6 ? 3 : 2;
      h.add(out, 'lever', { type: 'timeSignal', chimes: tc === 3 ? 3 : 1, color: tc, sound: null });
    }],
    // §11-6 モブの会話（赤）
    mobTalk: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'mobTalk', color: 3 }); }],
    // §11-7 期待度メーター（25・50% = 赤・80% = 金 hold。100% は確定 = confirm）
    expectMeter: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var pct = c.heat >= 4 && rng() < 0.6 ? 80 : rng() < 0.5 ? 50 : 25;
      h.add(out, 'lever', { type: 'expectMeter', pct: pct, color: pct >= 80 ? 4 : 3, hold: pct >= 80 });
    }],
    // §11-8 試験会場ステージ（金・hold）
    examStage: [function (H) { return H >= 4 ? 1.5 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'examStage', color: 4, sound: null, hold: true }); }],
    // §11-9 合格発表（見つからない = 金のガセ。見つかる = 確定 = confirm）
    passBoard: [function (H) { return H >= 4 ? 1 : 0; }, function (out, c, rng, h) { h.add(out, 'after', { type: 'passBoard', found: false, color: 4, sound: null }); }],
    // §12-4 付箋（黄 = 青・ピンク = 緑・赤 = 赤。重なるほど熱い。いちばん上の色 = 熱さ以下）
    stickyNote: [function (H) { return H >= 1 ? 2 : 0; }, function (out, c, rng, h) {
      var top = Math.min(c.heat, 3), notes = [];
      for (var i = 1; i <= top; i++) if (i === top || rng() < 0.5) notes.push(i);
      h.add(out, 'lever', { type: 'stickyNote', notes: notes, color: top });
    }],
    // §12-5 カメラのズーム（緑）
    cameraZoom: [function (H) { return H >= 2 ? 2 : 0; }, function (out, c, rng, h) { h.add(out, 'lever', { type: 'cameraZoom', color: 2 }); }],
    // §12-6 予言カード（星・月 = 赤・太陽 = 金 hold）
    omenCard: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var sun = c.heat >= 4 && rng() < 0.6;
      h.add(out, 'lever', { type: 'omenCard', card: sun ? 'sun' : rng() < 0.5 ? 'star' : 'moon', color: sun ? 4 : 3, hold: sun });
    }],
    // §12-7 落雷（1 回 = 赤・2 回 = 金 hold）
    lightning: [function (H) { return H >= 3 ? 2 : 0; }, function (out, c, rng, h) {
      var two = c.heat >= 4 && rng() < 0.6;
      h.add(out, 'lever', { type: 'lightning', n: two ? 2 : 1, color: two ? 4 : 3, sound: 'thunder', hold: two });
    }],
    // §12-8 「よくできました」スタンプ（金。花丸は確定 = confirm）
    stamp: [function (H) { return H >= 4 ? 1 : 0; }, function (out, c, rng, h) { h.add(out, 'after', { type: 'stamp', hanamaru: false, color: 4, sound: null }); }],
    // §12-9 停止ボタンの合体（金）: 押し順ベル（小役 bell・ナビ）のゲームには出さない
    stopMerge: [function (H, c) { return H >= 4 && c.koyaku !== 'bell' && !c.navi ? 1.5 : 0; },
                function (out, c, rng, h) { h.add(out, 'lever', { type: 'stopMerge', color: 4, sound: 'push_appear' }); }],
  };

  // ── 確定（当たりのときだけ・告知の手前）: [重み, ステップ] ──
  var CONF = {
    // §11-10 台が逆さま
    cabinetFlip: [3, function () { return { type: 'cabinetFlip', color: 5, sound: 'kyuin', announce: true }; }],
    // §11-9 合格発表（自分の番号が見つかる）
    passBoard: [2, function () { return { type: 'passBoard', found: true, color: 5, sound: null, announce: true }; }],
    // §11-7 期待度メーター 100%
    expectMeter: [2, function () { return { type: 'expectMeter', pct: 100, color: 5, sound: null, announce: true }; }],
    // §12-10 全部7（一瞬だけ。出目は本当の結果）
    allSeven: [3, function () { return { type: 'allSeven', color: 5, sound: 'kyuin', announce: true }; }],
    // §12-8 花丸スタンプ
    stamp: [2, function () { return { type: 'stamp', hanamaru: true, color: 5, sound: null, announce: true }; }],
  };
  var ALWAYS_CONFIRM = ['cabinetFlip', 'allSeven'];
  var ANY_CONFIRM = ['timeStop', 'leverFly'].concat(ALWAYS_CONFIRM);

  // ── §13 小さな演出（白〜緑・1 つまで・通常時だけ）: [type, 最小の色, 最大の色] ──
  var SMALL = [['stretch', 0, 0], ['memo', 0, 0], ['butterfly', 0, 0], ['sevenGlint', 0, 0], ['highStop', 0, 0], ['lcdBright', 0, 0],
               ['fastClouds', 0, 0], ['sneeze', 0, 0], ['dotsBubble', 0, 1], ['pageFlip', 0, 1], ['oneLamp', 0, 1], ['lookBack', 1, 1],
               ['skyGlint', 1, 1], ['coffee', 1, 1], ['doodle', 1, 1], ['alarm', 1, 2], ['waveHand', 1, 2], ['hmm', 2, 2],
               ['frameTint', 2, 2], ['mobStop', 2, 2]];
  function small(c, rng) {
    var H = c.heat;
    var r = pickW(SMALL.map(function (x) { return [x, H >= x[1] ? 1 : 0]; }), rng);
    if (!r) return null;
    var col = Math.min(r[2], H);
    if (col > r[1] && rng() < 0.5) col = r[1];   // 白〜青などは低い色も出る
    var st = { type: r[0], color: col };
    if (r[0] === 'waveHand') st.n = col >= 2 ? 2 : 1;
    if (r[0] === 'highStop') st.reel = 1 + Math.floor(rng() * 3);   // n 本目の停止音が少し高い
    return st;
  }

  function rows(table, H, c) { return Object.keys(table).map(function (k) { return [k, table[k][0](H, c)]; }); }

  function decorate(out, c, rng, h) {
    var lottery = ['normal', 'cz', 'hikimodoshi'].indexOf(c.mode) >= 0;
    if (!lottery || (c.cue && c.cue.battle)) return;   // バトル中はバトルが主役
    if (!h.hasAny(out)) return;                        // 演出の頻度は変えない（何も出ないゲームには足さない）
    var H = c.heat;
    if (!has(out, FX4_AIR) && rng() < AIR_P[H]) { var a = pickW(rows(AIR, H, c), rng); if (a) h.add(out, 'lever', AIR[a][1](c, rng)); }
    if (!has(out, FX4_HOT) && rng() < HOT_P[H]) { var k = pickW(rows(HOT, H, c), rng); if (k) HOT[k][1](out, c, rng, h); }
    // 確定（fx4 の確定と合わせて 1 つまで）
    var fx4Confirm = has(out, ANY_CONFIRM) || ['after', 'next'].some(function (t) { return out[t].some(function (x) { return x.type === 'testReturn' && x.score === 100; }); });
    if (c.win && !fx4Confirm && rng() < CONFIRM_P) {
      var f = pickW(Object.keys(CONF).map(function (k2) { return [k2, onStopOk(out, k2) ? CONF[k2][0] : 0]; }), rng);
      if (f) beforeReveal(out, CONF[f][1]());
    }
    if (c.mode === 'normal' && rng() < SMALL_P) { var s = small(c, rng); if (s) h.add(out, 'lever', s); }
  }

  var SMALL_T = SMALL.map(function (r) { return r[0]; }) || [];
  var TYPES = Object.keys(AIR).concat(Object.keys(HOT), Object.keys(CONF).filter(function (k) { return !HOT[k]; }), SMALL_T);
  return { decorate: decorate, TYPES: TYPES, CONFIRM: ALWAYS_CONFIRM.slice(), AIR: Object.keys(AIR), HOT: Object.keys(HOT), SMALL: SMALL_T,
           SMALL_RANGE: SMALL || [] };
});

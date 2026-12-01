// スロットの機種定義（確率表）。サーバー(require)とブラウザ(window.SlotSpec)の両方で読む。
// 確率は 1 ゲームあたり。配列は設定 1..6（添字 = 設定-1）。
// 数値は scripts/slot-sim.js で機械割・平均獲得・CZ 成功率・極の割合が目標内に入ることを確かめて決めた（npm run sim）。
// 押し順ベルは全 mode 共通で高確率（約1/2）。通常時は 1/6 でしか当たらず減り、AT 中はナビで 8 枚取れて増える。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotSpec = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // replay: 3 は「価値」（実際の払い出しは 0 で、次の1回転が無料＝BET 0。エンジンが扱う）
  var PAYOUT = { replay: 3, bell: 8, bellMiss: 1, cherry: 2, watermelon: 6, chance: 1, miss: 0 }; // bellMiss = 押し順ベルを外したとき
  var BET = 3;
  var CHALLENGE_GAMES = 10; // 継続チャレンジのゲーム数（残りは常にここから数える）
  // 液晶ステージ（昼→夕→夜）の移り変わり（1ゲームあたり。見た目だけ）。hit = 本物の前兆（行き先 AT/CZ）中、miss = それ以外。
  // up = 1段上がる、down = 昼に戻る
  var STAGE_MOVE = { hit: { up: 0.12, down: 0.01 }, miss: { up: 0.03, down: 0.04 } };
  var MODELS = {
    A: {
      id: 'A', name: '荒い',
      replay: 1 / 7.3,
      bell: 1 / 2.2,                                              // 押し順ベル（通常時は 1/6 で 8 枚、外すと 1 枚）
      atBell: 1 / 1.6,                                            // AT 中（decide/at/challenge）の押し順ベル（ナビで 8 枚）
      atBellKiwami: 1 / 1.31,                                    // 極の AT 中の押し順ベル
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],           // 設定差（推理材料）
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],         // 設定差（推理材料）
      battleChanceMult: 8,                                        // バトル中（前兆バトル・昇格バトル）のチャンス目は 8 倍（仲間の参戦専用・ハズレから）
      atOnRare: { cherry: 0.01, watermelon: 0.03, chance: 0.15 }, // レア小役での AT 当選（前兆 dest at）
      czOnRare: { cherry: 0.10, watermelon: 0.20, chance: 0.40 }, // レア小役での CZ 当選（前兆 dest cz）
      fakeZencho: 1 / 150,                                        // 外れ前兆（ガセ）
      czGames: 10, czWin: 0.03, czWinRare: { cherry: 0.30, watermelon: 0.50, chance: 1 },
      decideGames: 6,                                            // 決定フェーズのゲーム数
      decideBase: 0,
      atDirect: [1/1500, 1/1000, 1/870, 1/770, 1/700, 1/650],     // 通常時の AT 直撃 → 前兆(dest at)
      czRate: [1/440, 1/370, 1/325, 1/290, 1/265, 1/245],         // 通常時の CZ 当選 → 前兆(dest cz)
      ceiling: 1200, ceilingKiwami: 0.5,       // 天井 1200G・天井の AT は 50% で極（2026-11-30）
      uwanoseTable: [[0, 99], [10, 1]],       // [G, 重み]
      uwanoseTableKiwami: [[0, 98], [10, 2]],
      atUwanose: { cherry: [0.10, 10], watermelon: [0.15, 20], chance: [0.5, 30] },                   // AT 本編のレア上乗せ [確率, G]
      kiwamiOnChance: [0.03, 0.032, 0.034, 0.036, 0.038, 0.04],
      kiwamiOnReversal: 0.08,
      kiwamiOnContinue: [0.066, 0.068, 0.067, 0.066, 0.067, 0.064], // 継続のたびの極への昇格
      naviHide: { hit: 0.25, miss: 0.015 },                        // AT 中のナビ消失（上乗せ・極昇格のあるゲーム / それ以外）
      surpriseNavi: { hit: 0.15, miss: 0.02 },                    // 通常時・前兆中の押し順ベルで突然ナビ（本物の前兆 / それ以外）
      decideSmall: [[1, 30], [2, 25], [3, 20], [4, 15], [5, 10]],           // 決定フェーズで毎ゲームかならず上乗せ（G, 重み）
      decideSmallKiwami: [[3, 35], [4, 25], [5, 17], [6, 12], [7, 7], [8, 4]], // 極は +3〜8G
      decideBaseKiwami: 30,                                      // 極の決定フェーズの初期 G 数
      freezeOnAt: 0.02,
      cont: [0.54, 0.545, 0.545, 0.55, 0.55, 0.55],                 // 継続チャレンジの継続率
      contKiwami: [0.7, 0.716, 0.732, 0.748, 0.764, 0.78],
      retryRate: [0.14, 0.145, 0.15, 0.155, 0.16, 0.165],        // 継続チャレンジ失敗時の再チャレンジ（1回だけ）
      sevenOverflowGames: 8,                                     // ボーナスタイム: 7 個を超えた 7 は 1 個につき +10G
      extendRate: 0.15, extendRateKiwami: 0.28, extendGames: 5,   // 決定フェーズの延長（1回だけ・+5G）
      hikiGames: 10,                                              // 引き戻しゾーンのゲーム数（継続チャレンジ失敗の後）
      hikiWin: [0.0065, 0.007, 0.0074, 0.0078, 0.0083, 0.0087],        // 引き戻し: 1ゲームの成功確率（レア小役以外）
      hikiWinRare: { cherry: 0.15, watermelon: 0.30, chance: 1 }, // 引き戻し: レア小役での成功確率（チャンス目は確定）
      endingGain: 2400
    },
    B: {
      id: 'B', name: '甘い',
      replay: 1 / 4.8,
      bell: 1 / 2,
      atBell: 1 / 1.76,
      atBellKiwami: 1 / 1.43,
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],           // 設定差（推理材料）
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],         // 設定差（推理材料）
      battleChanceMult: 8,                                        // バトル中（前兆バトル・昇格バトル）のチャンス目は 8 倍（仲間の参戦専用・ハズレから）
      atOnRare: { cherry: 0.01, watermelon: 0.03, chance: 0.15 }, // レア小役での AT 当選（前兆 dest at）
      czOnRare: { cherry: 0.10, watermelon: 0.20, chance: 0.40 }, // レア小役での CZ 当選（前兆 dest cz）
      fakeZencho: 1 / 300,                                        // 外れ前兆（ガセ）
      czGames: 6, czWin: 0.05, czWinRare: { cherry: 0.30, watermelon: 0.50, chance: 1 },
      decideGames: 3,                                            // 決定フェーズのゲーム数
      decideBase: 0,
      atDirect: [1/190, 1/162, 1/138, 1/122, 1/113, 1/113],
      czRate: [1/205, 1/182, 1/168, 1/155, 1/145, 1/140],
      ceiling: 600, ceilingKiwami: 0.5,        // 天井 600G・天井の AT は 50% で極（2026-11-30）
      uwanoseTable: [[0, 99], [10, 1]],       // [G, 重み]
      uwanoseTableKiwami: [[0, 99], [10, 1]],
      atUwanose: { cherry: [0.05, 10], watermelon: [0.10, 10], chance: [0.3, 15] },                   // AT 本編のレア上乗せ [確率, G]
      kiwamiOnChance: [0.03, 0.033, 0.036, 0.039, 0.042, 0.045],
      kiwamiOnReversal: 0.08,
      kiwamiOnContinue: [0.105, 0.115, 0.09, 0.083, 0.075, 0.058],
      naviHide: { hit: 0.25, miss: 0.015 },                        // AT 中のナビ消失（上乗せ・極昇格のあるゲーム / それ以外）
      surpriseNavi: { hit: 0.15, miss: 0.02 },                    // 通常時・前兆中の押し順ベルで突然ナビ（本物の前兆 / それ以外）
      decideSmall: [[1, 30], [2, 25], [3, 20], [4, 15], [5, 10]],           // 決定フェーズで毎ゲームかならず上乗せ（G, 重み）
      decideSmallKiwami: [[3, 35], [4, 25], [5, 17], [6, 12], [7, 7], [8, 4]], // 極は +3〜8G
      decideBaseKiwami: 15,
      freezeOnAt: 0.065,
      cont: [0.2, 0.205, 0.21, 0.23, 0.25, 0.27],
      contKiwami: [0.7, 0.704, 0.708, 0.712, 0.716, 0.72],
      retryRate: [0.14, 0.145, 0.15, 0.155, 0.16, 0.165],
      sevenOverflowGames: 4,
      extendRate: 0.3, extendRateKiwami: 0.15, extendGames: 5,
      hikiGames: 5,
      hikiWin: [0.024, 0.0244, 0.0248, 0.0252, 0.0256, 0.026],
      hikiWinRare: { cherry: 0.15, watermelon: 0.30, chance: 1 },
      endingGain: 2400
    }
  };
  // 台 1..8 → 機種（1〜4 が A、5〜8 が B）
  var MACHINES = [1, 2, 3, 4, 5, 6, 7, 8].map(function (id) { return { id: id, model: id <= 4 ? 'A' : 'B' }; });
  // 設定の配分（台ごとに独立。設定1..6 の重み）
  var SETTING_WEIGHTS = [35, 20, 20, 12, 8, 5];
  // 速報に載せる AT の条件
  var FEED_MIN_GAIN = 300, FEED_MIN_SETS = 5;
  // 熱さ（期待度）の抽選表。見た目だけに使い、結果には影響しない（エンジンが結果を決めた後に別の乱数で引く）。
  // 色: 0 なし / 1 青 / 2 緑 / 3 赤 / 4 金 / 5 虹。配列は色 0..5 の重み。
  // hit = 真実が当たり、miss = 外れ。虹（5）は miss では必ず 0（確定演出）。
  var HEAT = {
    normal:    { hit: [30, 20, 18, 17, 10, 5],  miss: [72, 16, 7, 4, 1, 0] },  // 通常時・前兆中: 前兆の行き先が at/cz か、このゲームで当選
    cz:        { hit: [10, 18, 22, 25, 15, 10], miss: [35, 30, 20, 12, 3, 0] }, // CZ: 成功するか（CZ 開始時に決めた成否）
    at:        { hit: [5, 10, 20, 30, 22, 13],  miss: [70, 18, 8, 3, 1, 0] },   // AT 本編: このゲームでレア上乗せ・極への昇格があるか
    challenge: { hit: [5, 15, 20, 27, 20, 13],  miss: [25, 32, 24, 14, 5, 0] }, // 継続チャレンジ: 継続するか
    hikimodoshi: { hit: [5, 15, 20, 27, 20, 13], miss: [40, 30, 18, 10, 2, 0] }, // 引き戻しゾーン: 成功するか（開始時に決めた成否）
    // 決定フェーズ: このゲームの上乗せ G 数ごと（表にない G 数は、それ以下で一番大きいキーを使う）
    decide: {
      0:   [60, 22, 10, 6, 2, 0],
      10:  [25, 30, 25, 15, 4, 1],
      20:  [10, 25, 30, 25, 8, 2],
      30:  [5, 15, 30, 30, 15, 5],
      50:  [0, 5, 15, 35, 30, 15],
      100: [0, 0, 5, 25, 40, 30],
      300: [0, 0, 0, 10, 30, 60]
    },
    bg:    { hit: [0, 30, 25, 25, 12, 8], miss: [0, 50, 30, 17, 3, 0] },      // 継続チャレンジ開始の背景（1〜5）
    enemy: { win: [50, 35, 15], lose: [15, 35, 50] }                           // 前兆バトルの敵 1 弱 / 2 中 / 3 強
  };
  // 先読みカウントダウン（液晶の隅の数字が N→0。見た目だけ・fxRng で引く）。
  // hit = 本物の前兆（行き先 at/cz）で残り G がちょうど N のゲームに始まる割合（N = 残り G なので 0 は前兆の決着ゲーム）。
  // miss = 通常時（前兆でない）の 1 ゲームあたり。N は len の重み（3 が多い）。ガセ前兆の中では始めない
  var COUNTDOWN = { hit: { 3: 0.12, 4: 0.06, 5: 0.04 }, miss: 0.008, len: [[3, 70], [4, 20], [5, 10]] };
  return { PAYOUT: PAYOUT, BET: BET, MODELS: MODELS, MACHINES: MACHINES, SETTING_WEIGHTS: SETTING_WEIGHTS,
           FEED_MIN_GAIN: FEED_MIN_GAIN, FEED_MIN_SETS: FEED_MIN_SETS, HEAT: HEAT,
           CHALLENGE_GAMES: CHALLENGE_GAMES, STAGE_MOVE: STAGE_MOVE, COUNTDOWN: COUNTDOWN };
});

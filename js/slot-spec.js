// スロットの機種定義（確率表）。サーバー(require)とブラウザ(window.SlotSpec)の両方で読む。
// 確率は 1 ゲームあたり。配列は設定 1..6（添字 = 設定-1）。
// 数値は scripts/slot-sim.js で機械割・平均獲得・CZ 成功率・極の割合が目標内に入ることを確かめて決めた（npm run sim）。
// 押し順ベルは全 mode 共通で高確率（約1/2）。通常時は 1/6 でしか当たらず減り、AT 中はナビで 8 枚取れて増える。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotSpec = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var PAYOUT = { replay: 3, bell: 8, bellMiss: 1, cherry: 2, watermelon: 6, chance: 1, miss: 0 }; // bellMiss = 押し順ベルを外したとき
  var BET = 3;
  var MODELS = {
    A: {
      id: 'A', name: '荒い',
      replay: 1 / 7.3,
      bell: 1 / 2.2,                                              // 押し順ベル（通常時は 1/6 で 8 枚、外すと 1 枚）
      atBell: 1 / 1.5,                                            // AT 中（decide/at/challenge）の押し順ベル（ナビで 8 枚）
      atBellKiwami: 1 / 1.235,                                    // 極の AT 中の押し順ベル
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],           // 設定差（推理材料）
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],         // 設定差（推理材料）
      atOnRare: { cherry: 0.01, watermelon: 0.03, chance: 0.15 }, // レア小役での AT 当選（前兆 dest at）
      czOnRare: { cherry: 0.10, watermelon: 0.20, chance: 0.40 }, // レア小役での CZ 当選（前兆 dest cz）
      fakeZencho: 1 / 150,                                        // 外れ前兆（ガセ）
      czGames: 10, czWin: 0.03, czWinRare: { cherry: 0.30, watermelon: 0.50, chance: 1 },
      decideGames: 10,                                            // 決定フェーズのゲーム数
      decideBase: 5,
      atDirect: [1/1200, 1/1080, 1/900, 1/820, 1/740, 1/660],     // 通常時の AT 直撃 → 前兆(dest at)
      czRate: [1/380, 1/350, 1/320, 1/295, 1/270, 1/245],         // 通常時の CZ 当選 → 前兆(dest cz)
      ceiling: 1000,                                              // 天井（通常時のゲーム数）
      uwanoseTable: [[0, 93], [10, 4.2], [20, 1.4], [30, 0.7], [50, 0.45], [100, 0.2], [300, 0.05]],       // [G, 重み]
      uwanoseTableKiwami: [[0, 80], [10, 12], [20, 4], [30, 2.2], [50, 1.2], [100, 0.5], [300, 0.1]],
      atUwanose: { cherry: [0.10, 10], watermelon: [0.15, 20], chance: [0.5, 30] },                   // AT 本編のレア上乗せ [確率, G]
      kiwamiOnChance: [0.03, 0.032, 0.034, 0.036, 0.038, 0.04],
      kiwamiOnReversal: 0.15,
      freezeOnAt: 1 / 50,
      cont: [0.65, 0.655, 0.66, 0.667, 0.675, 0.685],                 // 継続チャレンジの継続率
      contKiwami: [0.82, 0.825, 0.83, 0.835, 0.84, 0.845],
      endingGain: 2400
    },
    B: {
      id: 'B', name: '甘い',
      replay: 1 / 4.8,
      bell: 1 / 2,
      atBell: 1 / 1.68,
      atBellKiwami: 1 / 1.39,
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],           // 設定差（推理材料）
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],         // 設定差（推理材料）
      atOnRare: { cherry: 0.01, watermelon: 0.03, chance: 0.15 }, // レア小役での AT 当選（前兆 dest at）
      czOnRare: { cherry: 0.10, watermelon: 0.20, chance: 0.40 }, // レア小役での CZ 当選（前兆 dest cz）
      fakeZencho: 1 / 300,                                        // 外れ前兆（ガセ）
      czGames: 6, czWin: 0.05, czWinRare: { cherry: 0.30, watermelon: 0.50, chance: 1 },
      decideGames: 6,                                            // 決定フェーズのゲーム数
      decideBase: 3,
      atDirect: [1/110, 1/105, 1/100, 1/95, 1/89, 1/80],
      czRate: [1/118, 1/111, 1/105, 1/100, 1/95, 1/91],
      ceiling: 500,
      uwanoseTable: [[0, 98], [10, 2]],       // [G, 重み]
      uwanoseTableKiwami: [[0, 80], [10, 15], [20, 4], [30, 1]],
      atUwanose: { cherry: [0.05, 10], watermelon: [0.10, 10], chance: [0.3, 15] },                   // AT 本編のレア上乗せ [確率, G]
      kiwamiOnChance: [0.03, 0.033, 0.036, 0.039, 0.042, 0.045],
      kiwamiOnReversal: 0.15,
      freezeOnAt: 1 / 50,
      cont: [0.50, 0.505, 0.51, 0.515, 0.52, 0.525],
      contKiwami: [0.75, 0.76, 0.77, 0.78, 0.79, 0.80],
      endingGain: 2400
    }
  };
  // 台 1..8 → 機種（1〜4 が A、5〜8 が B）
  var MACHINES = [1, 2, 3, 4, 5, 6, 7, 8].map(function (id) { return { id: id, model: id <= 4 ? 'A' : 'B' }; });
  // 設定の配分（台ごとに独立。設定1..6 の重み）
  var SETTING_WEIGHTS = [35, 20, 20, 12, 8, 5];
  // 速報に載せる AT の条件
  var FEED_MIN_GAIN = 300, FEED_MIN_SETS = 5;
  return { PAYOUT: PAYOUT, BET: BET, MODELS: MODELS, MACHINES: MACHINES, SETTING_WEIGHTS: SETTING_WEIGHTS,
           FEED_MIN_GAIN: FEED_MIN_GAIN, FEED_MIN_SETS: FEED_MIN_SETS };
});

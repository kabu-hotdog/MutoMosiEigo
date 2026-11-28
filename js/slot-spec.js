// スロットの機種定義（確率表）。サーバー(require)とブラウザ(window.SlotSpec)の両方で読む。
// 確率は 1 ゲームあたり。配列は設定 1..6（添字 = 設定-1）。
// 数値は scripts/slot-sim.js で機械割・初当たり・平均獲得が目標内に入ることを確かめて決めた（npm run sim）。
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
      bell: 1 / 4.5,                                              // 押し順ベル（通常時は 1/6 で 8 枚、外すと 1 枚）
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],           // 設定差（推理材料）
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],         // 設定差（推理材料）
      atOnRare: { cherry: 0.01, watermelon: 0.03, chance: 0.15 }, // レア小役での AT 当選（前兆 dest at）
      czOnRare: { cherry: 0.10, watermelon: 0.20, chance: 0.40 }, // レア小役での CZ 当選（前兆 dest cz）
      fakeZencho: 1 / 150,                                        // 外れ前兆（ガセ）
      czGames: 10, czWin: 0.03, czWinRare: { cherry: 0.30, watermelon: 0.50, chance: 1 },
      decideGames: 10,                                            // 決定フェーズのゲーム数
      decideBase: 20,
      atDirect: [1/900, 1/850, 1/800, 1/750, 1/700, 1/650],       // 通常時の AT 直撃 → 前兆(dest at)
      czRate: [1/320, 1/305, 1/290, 1/275, 1/260, 1/245],         // 通常時の CZ 当選 → 前兆(dest cz)
      ceiling: 1000,                                              // 天井（通常時のゲーム数）
      uwanoseTable: [[0, 60], [10, 22], [20, 9], [30, 5], [50, 2.5], [100, 1.2], [300, 0.3]],       // [G, 重み]
      uwanoseTableKiwami: [[0, 35], [10, 25], [20, 15], [30, 12], [50, 8], [100, 4], [300, 1]],
      atUwanose: { cherry: [0.10, 10], watermelon: [0.15, 20], chance: [0.5, 30] },                   // AT 本編のレア上乗せ [確率, G]
      kiwamiOnChance: [0.08, 0.09, 0.10, 0.11, 0.12, 0.13],
      kiwamiOnReversal: 0.5,
      freezeOnAt: 1 / 50,
      cont: [0.75, 0.76, 0.77, 0.78, 0.79, 0.80],                 // 継続チャレンジの継続率
      contKiwami: [0.88, 0.885, 0.89, 0.895, 0.90, 0.905],
      endingGain: 2400
    },
    B: {
      id: 'B', name: '甘い',
      replay: 1 / 7.3,
      bell: 1 / 3.8,
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],           // 設定差（推理材料）
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],         // 設定差（推理材料）
      atOnRare: { cherry: 0.01, watermelon: 0.03, chance: 0.15 }, // レア小役での AT 当選（前兆 dest at）
      czOnRare: { cherry: 0.10, watermelon: 0.20, chance: 0.40 }, // レア小役での CZ 当選（前兆 dest cz）
      fakeZencho: 1 / 150,                                        // 外れ前兆（ガセ）
      czGames: 10, czWin: 0.03, czWinRare: { cherry: 0.30, watermelon: 0.50, chance: 1 },
      decideGames: 10,                                            // 決定フェーズのゲーム数
      decideBase: 10,
      atDirect: [1/450, 1/430, 1/400, 1/380, 1/350, 1/330],
      czRate: [1/220, 1/210, 1/200, 1/190, 1/180, 1/170],
      ceiling: 500,
      uwanoseTable: [[0, 60], [10, 22], [20, 9], [30, 5], [50, 2.5], [100, 1.2], [300, 0.3]],       // [G, 重み]
      uwanoseTableKiwami: [[0, 35], [10, 25], [20, 15], [30, 12], [50, 8], [100, 4], [300, 1]],
      atUwanose: { cherry: [0.10, 10], watermelon: [0.15, 20], chance: [0.5, 30] },                   // AT 本編のレア上乗せ [確率, G]
      kiwamiOnChance: [0.08, 0.09, 0.10, 0.11, 0.12, 0.13],
      kiwamiOnReversal: 0.5,
      freezeOnAt: 1 / 50,
      cont: [0.50, 0.52, 0.54, 0.56, 0.58, 0.60],
      contKiwami: [0.78, 0.79, 0.80, 0.81, 0.82, 0.83],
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

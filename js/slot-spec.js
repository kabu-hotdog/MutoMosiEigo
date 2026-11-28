// スロットの機種定義（確率表）。サーバー(require)とブラウザ(window.SlotSpec)の両方で読む。
// 確率は 1 ゲームあたり。配列は設定 1..6（添字 = 設定-1）。
// 数値は scripts/slot-sim.js で機械割・初当たり・平均獲得が目標内に入ることを確かめて決めた（npm run sim）。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotSpec = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var PAYOUT = { replay: 3, bell: 8, cherry: 2, watermelon: 6, chance: 1, miss: 0 };
  var BET = 3;
  var MODELS = {
    A: {
      id: 'A', name: '荒い',
      replay: 1 / 7.3,
      bell: 1 / 6.5,                                              // 通常時のベル
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],           // 設定差（推理材料）
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],         // 設定差（推理材料）
      atDirect: [1/708, 1/650, 1/590, 1/530, 1/470, 1/410],       // 通常時の AT 直撃
      atOnRare: { cherry: 0.02, watermelon: 0.04, chance: 0.20 }, // レア小役を引いた時の AT 当選率
      ceiling: 1000,                                              // 天井（通常時のゲーム数）
      setGames: 30,                                               // AT 1 セットのゲーム数
      atBell: 0.62,                                               // AT 中、ベル・ハズレ枠がベルになる割合（押し順ナビ）
      cont: [0.785, 0.79, 0.795, 0.80, 0.805, 0.81],              // セット継続率
      uwanose: { cherry: [0.5, 10], watermelon: [0.5, 20], chance: [1, 50] } // [確率, 上乗せG]
    },
    B: {
      id: 'B', name: '甘い',
      replay: 1 / 7.3,
      bell: 1 / 4.3,
      cherry: [1/60, 1/60, 1/60, 1/60, 1/60, 1/60],
      watermelon: [1/90, 1/86, 1/82, 1/78, 1/74, 1/70],
      chance: [1/300, 1/285, 1/270, 1/255, 1/240, 1/225],
      atDirect: [1/236, 1/218, 1/200, 1/182, 1/164, 1/146],
      atOnRare: { cherry: 0.02, watermelon: 0.04, chance: 0.20 },
      ceiling: 500,
      setGames: 20,
      atBell: 0.62,
      cont: [0.55, 0.57, 0.59, 0.61, 0.63, 0.65],
      uwanose: { cherry: [0.3, 5], watermelon: [0.3, 10], chance: [1, 20] }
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

// 弱い予告の抽選（見た目だけ。結果には影響しない）。v2 では通常時・前兆のゲームだけで使う（js/slot.js）。
// 入力は小役だけ。サーバーは前兆の行き先などの秘密を返さないので、予告は小役の強さだけで決める。
// level: none < weak < mid < strong。前兆の決着・AT 当選の告知（バトル・ブラックアウト）は cue / events で別に出す。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotFx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // [level, 重み]
  var TABLE = {
    chance:     [['strong', 30], ['mid', 40], ['weak', 30]],
    watermelon: [['mid', 30], ['weak', 40], ['none', 30]],
    cherry:     [['weak', 30], ['none', 70]],
    other:      [['strong', 0.5], ['mid', 2], ['weak', 6], ['none', 91.5]]  // ガセ（外れの予告）
  };

  function weighted(rows, rng) {
    var total = rows.reduce(function (a, r) { return a + r[1]; }, 0), x = rng() * total;
    for (var i = 0; i < rows.length; i++) { if (x < rows[i][1]) return rows[i][0]; x -= rows[i][1]; }
    return rows[rows.length - 1][0];
  }

  // input: { koyaku } → { level, kind }
  //   kind: flash（フラッシュ）/ tint（色の変化）/ cutin（カットイン）/ freeze（リールが止められない）/ rival（ライバルのカットイン）/ none
  function pick(input, rng) {
    var level = weighted(TABLE[input.koyaku] || TABLE.other, rng), kind = 'none';
    if (level === 'weak') kind = rng() < 0.5 ? 'flash' : 'tint';
    else if (level === 'mid') kind = rng() < 0.5 ? 'cutin' : 'freeze';
    else if (level === 'strong') kind = 'rival';
    return { level: level, kind: kind };
  }

  return { pick: pick };
});

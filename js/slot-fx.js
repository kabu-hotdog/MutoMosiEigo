// 演出の抽選（見た目だけ。結果には影響しない）。入力はサーバーの結果、出力は js/slot.js が再生する演出の種類。
// level: none < weak < mid < strong < sure。sure（blackout）は AT 当選時だけ。ガセ（外れの強演出）もある。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotFx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // [level, 重み]
  var TABLE = {
    win:        [['sure', 30], ['strong', 40], ['mid', 20], ['weak', 10]],
    chance:     [['strong', 30], ['mid', 40], ['weak', 30]],
    watermelon: [['mid', 30], ['weak', 40], ['none', 30]],
    cherry:     [['weak', 30], ['none', 70]],
    other:      [['strong', 0.5], ['mid', 2], ['weak', 6], ['none', 91.5]]
  };

  function weighted(rows, rng) {
    var total = rows.reduce(function (a, r) { return a + r[1]; }, 0), x = rng() * total;
    for (var i = 0; i < rows.length; i++) { if (x < rows[i][1]) return rows[i][0]; x -= rows[i][1]; }
    return rows[rows.length - 1][0];
  }

  // input: { mode: 回す前の state.mode, koyaku, events }
  // 戻り値: { level, kind, win, uwanose(上乗せG合計), setEnd, cont, atEnd({sets,gain}|null) }
  function pick(input, rng) {
    var ev = input.events || [];
    var has = function (t) { return ev.some(function (e) { return e.type === t; }); };
    var out = { level: 'none', kind: 'none', win: false, uwanose: 0, setEnd: false, cont: false, atEnd: null };

    if (input.mode === 'at') {
      out.kind = 'at';
      ev.forEach(function (e) {
        if (e.type === 'uwanose') out.uwanose += e.games;
        if (e.type === 'set_continue') { out.setEnd = true; out.cont = true; }
        if (e.type === 'at_end') { out.setEnd = true; out.atEnd = { sets: e.sets, gain: e.gain }; }
      });
      return out;
    }

    out.win = has('at_win');
    out.level = weighted(out.win ? TABLE.win : (TABLE[input.koyaku] || TABLE.other), rng);
    switch (out.level) {
      case 'weak': out.kind = rng() < 0.5 ? 'flash' : 'tint'; break;      // フラッシュ／色の変化
      case 'mid': out.kind = rng() < 0.5 ? 'cutin' : 'freeze'; break;     // カットイン／リールが止まらない
      case 'strong': out.kind = rng() < 0.5 ? 'battle' : 'rival'; break;
      case 'sure': out.kind = 'blackout'; break;
      default: out.kind = 'none';
    }
    return out;
  }

  return { pick: pick };
});

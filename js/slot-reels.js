// リールの絵柄配列と停止形。結果（小役）はサーバーが決め、画面はそれに合う停止位置を選ぶだけ（引き込み）。
// 停止位置 p = 中段（ペイライン）に STRIPS[reel][p] が来る位置。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotReels = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var SYMBOLS = ['7', 'BAR', '🍒', '🔔', '🍉', '🔁'];
  var STRIPS = [
    ['7','🔔','🔁','🍉','🔔','🍒','🔁','BAR','🔔','🔁','🍉','🔔','🍒','🔁','7','🔔','🔁','BAR','🍉','🔁'],
    ['7','🔁','🔔','🍉','🔁','🔔','BAR','🍒','🔔','🔁','🍉','🔔','🔁','7','🔔','🍒','🔁','BAR','🔔','🍉'],
    ['BAR','🔔','🔁','🍉','🔔','7','🔁','🍒','🔔','🍉','🔁','🔔','BAR','🔁','7','🔔','🍒','🔁','🔔','🍉']
  ];
  var TRIPLE = { '🔁': 'replay', '🔔': 'bell', '🍉': 'watermelon' };

  function lineOf(stops) { return stops.map(function (p, i) { return STRIPS[i][p]; }); }

  // 中段の出目 → 小役。'none' = どの小役にも当たらない特殊な形（7揃い・BAR揃いなど。使わない）
  function classify(line) {
    if (line[0] === line[1] && line[1] === line[2]) return TRIPLE[line[0]] || (line[0] === '🍒' ? 'cherry' : 'none');
    if (line[0] === '🍒') return 'cherry';
    if (line[0] === '7' && line[1] === '7' && line[2] === 'BAR') return 'chance';
    return 'miss';
  }

  function positions(reel, sym) {
    var out = [];
    STRIPS[reel].forEach(function (s, i) { if (s === sym) out.push(i); });
    return out;
  }
  function pick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }
  function randomStop(reel, rng) { return Math.floor(rng() * STRIPS[reel].length); }

  // 小役に合う停止位置 [左, 中, 右] を選ぶ
  function stopsFor(koyaku, rng) {
    var sym = { replay: '🔁', bell: '🔔', watermelon: '🍉' }[koyaku];
    if (sym) return [0, 1, 2].map(function (i) { return pick(positions(i, sym), rng); });
    if (koyaku === 'chance') return [pick(positions(0, '7'), rng), pick(positions(1, '7'), rng), pick(positions(2, 'BAR'), rng)];
    for (var n = 0; n < 1000; n++) {
      var s = koyaku === 'cherry'
        ? [pick(positions(0, '🍒'), rng), randomStop(1, rng), randomStop(2, rng)]
        : [randomStop(0, rng), randomStop(1, rng), randomStop(2, rng)];
      var line = lineOf(s);
      var same = line[0] === line[1] && line[1] === line[2];
      if (!same && classify(line) === koyaku) return s;
    }
    throw new Error('stopsFor: 停止形が見つからない ' + koyaku);
  }

  return { SYMBOLS: SYMBOLS, STRIPS: STRIPS, lineOf: lineOf, classify: classify, stopsFor: stopsFor };
});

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

  // 見えている5本のライン（中段が先頭）。上段・下段・斜め2本は「揃って見える」偽の当たりを避けるための検査対象
  function visibleLines(stops) {
    var t = stops.map(function (p, i) { return STRIPS[i][(p + STRIPS[i].length - 1) % STRIPS[i].length]; });
    var m = lineOf(stops);
    var b = stops.map(function (p, i) { return STRIPS[i][(p + 1) % STRIPS[i].length]; });
    return [m, t, b, [t[0], m[1], b[2]], [b[0], m[1], t[2]]];
  }

  function allSame(l) { return l[0] === l[1] && l[1] === l[2]; }

  // 中段以外の見た目がきれいか: 揃い・7-7-BAR が無い／🍒は左リールに出るのがサクランボのときだけ
  function looksClean(koyaku, stops) {
    var lines = visibleLines(stops);
    for (var i = 1; i < lines.length; i++) {
      var l = lines[i];
      if (allSame(l)) return false;
      if (l[0] === '7' && l[1] === '7' && l[2] === 'BAR') return false;
    }
    if (koyaku !== 'cherry') {
      if (lines[1][0] === '🍒' || lines[0][0] === '🍒' || lines[2][0] === '🍒') return false;
    }
    return true;
  }

  // 小役に合う停止位置 [左, 中, 右] を選ぶ（中段が小役に合い、他の見える段にも偽の当たりが出ないものだけ）
  function stopsFor(koyaku, rng) {
    var fixed = { replay: '🔁', bell: '🔔', watermelon: '🍉' };
    var sym = fixed[koyaku];
    if (!sym && ['chance', 'cherry', 'miss'].indexOf(koyaku) < 0) throw new Error('stopsFor: 不明な小役 ' + koyaku);
    for (var n = 0; n < 1000; n++) {
      var s;
      if (sym) s = [0, 1, 2].map(function (i) { return pick(positions(i, sym), rng); });
      else if (koyaku === 'chance') s = [pick(positions(0, '7'), rng), pick(positions(1, '7'), rng), pick(positions(2, 'BAR'), rng)];
      else if (koyaku === 'cherry') s = [pick(positions(0, '🍒'), rng), randomStop(1, rng), randomStop(2, rng)];
      else s = [randomStop(0, rng), randomStop(1, rng), randomStop(2, rng)];
      var line = lineOf(s);
      if (!sym && koyaku !== 'chance' && allSame(line)) continue;
      if (classify(line) === koyaku && looksClean(koyaku, s)) return s;
    }
    throw new Error('stopsFor: 停止形が見つからない ' + koyaku);
  }

  return { SYMBOLS: SYMBOLS, STRIPS: STRIPS, lineOf: lineOf, visibleLines: visibleLines, looksClean: looksClean, classify: classify, stopsFor: stopsFor };
});

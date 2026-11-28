// リールの絵柄配列と停止形（v2・5ライン）。結果（小役）はサーバーが決め、画面はそれに合う停止位置を選ぶだけ（引き込み）。
// 停止位置 p = 中段に STRIPS[reel][p] が来る位置。窓は 上 = p-1、中 = p、下 = p+1（mod 20）。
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
  var N = 20;
  var TRIPLE = { '🔁': 'replay', '🔔': 'bell', '🍉': 'watermelon' };
  // 5ライン: 各リールで見る段（-1 = 上、0 = 中、+1 = 下）。順番は visibleLines と同じ（中・上・下・斜め↘・斜め↗）
  var LINES = [[0, 0, 0], [-1, -1, -1], [1, 1, 1], [-1, 0, 1], [1, 0, -1]];
  var KOYAKU = ['replay', 'bell', 'cherry', 'watermelon', 'chance', 'miss'];

  function lineOf(stops) { return stops.map(function (p, i) { return STRIPS[i][p]; }); }

  // 見えている5本のライン（中・上・下・斜め↘・斜め↗）。0..2 は 中・上・下 の行 = 9マス
  function visibleLines(stops) {
    return LINES.map(function (rows) {
      return rows.map(function (r, i) { return STRIPS[i][(stops[i] + r + N) % N]; });
    });
  }

  function sevensIn(stops) {
    var n = 0;
    visibleLines(stops).slice(0, 3).forEach(function (l) { l.forEach(function (s) { if (s === '7') n++; }); });
    return n;
  }

  // 5ラインの成立を判定する → { koyaku, line }
  //   成立する要素 = 各ラインの リプレイ/ベル/スイカ揃い・7-7-BAR（chance）・7-7-7（seven）、
  //                  および左リールの3段のどこかのチェリー（line = -1）。
  //   BAR-BAR-BAR がどこかにあれば 'none'（使わない形）。要素が2つ以上（2ライン、またはライン＋チェリー）なら 'multi'。
  function judge(stops) {
    var lines = visibleLines(stops), wins = [], barLine = -1;
    lines.forEach(function (l, i) {
      if (l[0] === l[1] && l[1] === l[2]) {
        if (TRIPLE[l[0]]) wins.push({ koyaku: TRIPLE[l[0]], line: i });
        else if (l[0] === '7') wins.push({ koyaku: 'seven', line: i });
        else if (l[0] === 'BAR' && barLine < 0) barLine = i;
      } else if (l[0] === '7' && l[1] === '7' && l[2] === 'BAR') wins.push({ koyaku: 'chance', line: i });
    });
    if (lines[0][0] === '🍒' || lines[1][0] === '🍒' || lines[2][0] === '🍒') wins.push({ koyaku: 'cherry', line: -1 });
    if (barLine >= 0) return { koyaku: 'none', line: barLine };
    if (wins.length > 1) return { koyaku: 'multi', line: wins[0].line };
    if (wins.length === 1) return wins[0];
    return { koyaku: 'miss', line: -1 };
  }

  // 全 8000 通りを一度だけ判定して「小役:7の個数」ごとに分ける（ライン別にも分ける）。
  // 乱数の候補を棄却する方式だと、ベル＋7が3個（8000通り中6通り）などで上限に届かないため、表から選ぶ。
  var TABLE = null;
  function table() {
    if (TABLE) return TABLE;
    TABLE = {};
    for (var a = 0; a < N; a++) for (var b = 0; b < N; b++) for (var c = 0; c < N; c++) {
      var s = [a, b, c], j = judge(s), key = j.koyaku + ':' + sevensIn(s);
      var byLine = TABLE[key] || (TABLE[key] = {});
      (byLine[j.line] || (byLine[j.line] = [])).push(s);
    }
    return TABLE;
  }
  function pick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }

  // 7の個数の規則:
  //   - 既定 0。0〜3 に丸める。
  //   - chance は 7-7-BAR なので最低 2 個（sevens < 2 は 2 として扱う）。
  //   - sevenLine（7-7-7 をラインに揃える）は必ず 3 個。
  function normSevens(koyaku, opts) {
    var n = Math.max(0, Math.min(3, Math.floor((opts && opts.sevens) || 0)));
    if (koyaku === 'chance' && n < 2) n = 2;
    if (koyaku === 'seven') n = 3;
    return n;
  }

  // 小役に合う停止位置 [左, 中, 右]。judge がちょうど koyaku になり（multi・意図しない成立なし）、
  // 9マスの 7 がちょうど sevens 個の形から選ぶ。揃うラインはまず均等に選び、その中から1つ選ぶ。
  // チェリー以外は左リールの3段にチェリーが出ない（judge が cherry/multi になるため自動的に満たす）。
  function stopsFor(koyaku, rng, opts) {
    if (KOYAKU.indexOf(koyaku) < 0) throw new Error('stopsFor: 不明な小役 ' + koyaku);
    if (opts && opts.sevenLine) koyaku = 'seven';
    var byLine = table()[koyaku + ':' + normSevens(koyaku, opts)];
    if (!byLine) throw new Error('stopsFor: 停止形が見つからない ' + koyaku);
    return pick(byLine[pick(Object.keys(byLine), rng)], rng).slice();
  }

  // 押し順ベル: hit = ベル成立、miss = ハズレ（左・中は同じ位置で、右だけ違う）。7 の個数は両方 opts.sevens。
  function bellStops(rng, opts) {
    var n = normSevens('bell', opts);
    for (var t = 0; t < 100; t++) {
      var hit = stopsFor('bell', rng, { sevens: n }), cands = [];
      for (var c = 0; c < N; c++) {
        var m = [hit[0], hit[1], c];
        if (judge(m).koyaku === 'miss' && sevensIn(m) === n) cands.push(m);
      }
      if (cands.length) return { hit: hit, miss: pick(cands, rng) };
    }
    throw new Error('bellStops: 停止形が見つからない');
  }

  return {
    SYMBOLS: SYMBOLS, STRIPS: STRIPS, LINES: LINES,
    lineOf: lineOf, visibleLines: visibleLines, judge: judge, stopsFor: stopsFor, bellStops: bellStops
  };
});

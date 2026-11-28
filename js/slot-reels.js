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

  // 押し順ベルを「好きな順に止める」ための停止位置（画面用）。
  //   bellStops は「右が最後」の前提だが、実際はどのリールが最後になるか分からない。そこで1本止めるたびに決める。
  //   fixed = すでに止めたリールの位置 [p|null, p|null, p|null]、reel = いま止めるリール。
  //   - reel が最後の1本なら { hit, miss }（そのリールの位置。hit はベル成立、miss はハズレ。7 は両方 opts.sevens 個）。
  //   - まだ後があるなら位置（数値）。残りのどのリールが最後になっても hit / miss の両方が作れる位置だけから選ぶ。
  //     （1本目: 残り2本のどちらが最後でも、もう1本の位置を選べば hit/miss が両方ある。2本目: 最後の1本で両方ある。）
  //   全 sevens(0..3)・全6通りの押し順で解があることは総当たりで確かめてある（test/slot-reels.test.js）。
  function finalAt(pos, k, n) {
    var hits = [], misses = [], s = pos.slice();
    for (var z = 0; z < N; z++) {
      s[k] = z;
      var key = keyOf(s);
      if (key === 'bell:' + n) hits.push(z);
      else if (key === 'miss:' + n) misses.push(z);
    }
    return { hits: hits, misses: misses };
  }
  function canFinish(pos, k, n) {
    var j = -1;
    for (var i = 0; i < 3; i++) if (i !== k && pos[i] == null) j = i;
    var s = pos.slice(), f;
    if (j < 0) { f = finalAt(s, k, n); return f.hits.length > 0 && f.misses.length > 0; }
    for (var q = 0; q < N; q++) {
      s[j] = q; f = finalAt(s, k, n);
      if (f.hits.length && f.misses.length) return true;
    }
    return false;
  }
  function bellNext(fixed, reel, rng, opts) {
    var n = normSevens('bell', opts);
    var pos = [0, 1, 2].map(function (i) { return fixed && fixed[i] != null ? fixed[i] : null; });
    if (pos[reel] != null) throw new Error('bellNext: すでに止まっているリール ' + reel);
    var free = [0, 1, 2].filter(function (i) { return i !== reel && pos[i] == null; });
    if (!free.length) {
      var f = finalAt(pos, reel, n);
      if (!f.hits.length || !f.misses.length) throw new Error('bellNext: 停止形が見つからない');
      return { hit: pick(f.hits, rng), miss: pick(f.misses, rng) };
    }
    var cands = [];
    for (var p = 0; p < N; p++) {
      pos[reel] = p;
      if (free.every(function (k) { return canFinish(pos, k, n); })) cands.push(p);
    }
    if (!cands.length) throw new Error('bellNext: 停止形が見つからない');
    return pick(cands, rng);
  }
  // 停止位置 → '小役:7の個数'（table() と同じ判定を引くだけ）
  var KEYS = null;
  function keyOf(s) {
    if (!KEYS) {
      KEYS = [];
      for (var a = 0; a < N; a++) for (var b = 0; b < N; b++) for (var c = 0; c < N; c++) {
        var t = [a, b, c]; KEYS.push(judge(t).koyaku + ':' + sevensIn(t));
      }
    }
    return KEYS[s[0] * N * N + s[1] * N + s[2]];
  }

  // リーチ目（確定目）: 当たらない形の「特別な並び」（7-BAR-7 / BAR-7-BAR）が 5 ラインのどこかに見える停止位置。
  //   judge はちょうど koyaku（成立する役は変わらない。7-BAR-7 は役ではない）。見つからなければ null。
  //   戻り値 { stops, line（並びが見えるラインの番号 = LINES の順）, pattern }。
  var REACH = [['7', 'BAR', '7'], ['BAR', '7', 'BAR']];
  var REACH_TABLE = null;
  function reachLine(stops) {
    var lines = visibleLines(stops);
    for (var i = 0; i < lines.length; i++) {
      for (var k = 0; k < REACH.length; k++) {
        var p = REACH[k];
        if (lines[i][0] === p[0] && lines[i][1] === p[1] && lines[i][2] === p[2]) return { line: i, pattern: p.join('-') };
      }
    }
    return null;
  }
  function reachStops(koyaku, rng) {
    if (!REACH_TABLE) {
      REACH_TABLE = {};
      for (var a = 0; a < N; a++) for (var b = 0; b < N; b++) for (var c = 0; c < N; c++) {
        var s = [a, b, c], r = reachLine(s);
        if (!r) continue;
        var k = judge(s).koyaku;
        (REACH_TABLE[k] || (REACH_TABLE[k] = [])).push({ stops: s, line: r.line, pattern: r.pattern });
      }
    }
    var list = REACH_TABLE[koyaku];
    if (!list || !list.length) return null;
    var e = pick(list, rng || Math.random);
    return { stops: e.stops.slice(), line: e.line, pattern: e.pattern };
  }

  return {
    SYMBOLS: SYMBOLS, STRIPS: STRIPS, LINES: LINES, REACH: REACH,
    lineOf: lineOf, visibleLines: visibleLines, judge: judge, stopsFor: stopsFor, bellStops: bellStops, bellNext: bellNext,
    reachStops: reachStops, reachLine: reachLine
  };
});

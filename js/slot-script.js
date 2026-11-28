// 台本（継続チャレンジの 7 の出方・前兆の流れ）を作る純粋関数。何にも依存しない。
// 結果（継続か終了か・前兆の行き先）は先に決まっていて、ここは「見せ方」だけを作る。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotScript = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function ri(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }

  // n ゲームに「各 0〜3 で合計 total」になるよう配る（total <= 3*n）
  function spread(n, total, rng) {
    var a = [], i, k;
    for (i = 0; i < n; i++) a.push(0);
    while (total > 0) {
      k = Math.floor(rng() * n);
      // 満杯なら次の空きへずらす（rng が偏っても止まらないように）
      for (var j = 0; j < n && a[k] >= 3; j++) k = (k + 1) % n;
      a[k]++; total--;
    }
    return a;
  }

  // 継続チャレンジ（10G で 7 を 7 個集める）の台本。
  // win=true: 継続。早期40／逆転25／終盤35。win=false: 終了。
  function sevenScript(win, rng, opts) {
    var s, sum, g, r, kind;
    opts = opts || {};
    if (!win) {
      s = ri(rng, 4, 6);
      g = spread(9, s, rng);
      g.push(ri(rng, 0, 6 - s > 3 ? 3 : 6 - s));
      return { script: g, reversal: false };
    }
    r = rng() * 100;
    kind = opts.forceReversal ? 'reversal' : r < 40 ? 'early' : r < 65 ? 'reversal' : 'late';
    if (kind === 'reversal') {
      g = spread(9, 4, rng);
      g.push(3);
      return { script: g, reversal: true };
    }
    if (kind === 'late') {
      s = ri(rng, 5, 6);
      g = spread(9, s, rng);
      g.push(7 - s);
      return { script: g, reversal: false };
    }
    // 早期: 2〜9G 目で 7 に届く。最後のゲーム以外では 7 に届かない
    g = []; sum = 0;
    var reach = ri(rng, 2, 9), i;
    for (i = 0; i < reach; i++) {
      var left = reach - 1 - i; // この後に残るゲーム数
      var lo = Math.max(0, 7 - sum - 3 * left); // 残りで間に合うための最小
      var hi = i === reach - 1 ? 3 : Math.min(3, 6 - sum); // 途中で届かない上限
      if (i === reach - 1) lo = Math.max(lo, 7 - sum);
      if (lo > 3) lo = 3;
      if (hi < lo) hi = lo;
      var v = ri(rng, lo, hi);
      g.push(v); sum += v;
      if (sum >= 7) break;
    }
    // 取りこぼし（届いていない）の保険: 届くまで足す
    while (sum < 7) { v = Math.min(3, 7 - sum); g.push(v); sum += v; }
    return { script: g, reversal: false };
  }

  // 前兆の台本。dest = 'at' | 'cz' | 'fake'
  function zenchoScript(dest, rng) {
    var total = ri(rng, 8, 32);
    var stageAt = Math.round(total * 0.4) + ri(rng, -2, 2);
    if ((dest === 'at' || dest === 'cz') && rng() < 0.4) stageAt = Math.round(total * 0.7);
    if (stageAt < 1) stageAt = 1;
    if (stageAt > total) stageAt = total;
    var p = dest === 'at' ? 0.7 : dest === 'cz' ? 0.5 : 0.35;
    var battle = total >= 4 && rng() < p;
    return { left: total, total: total, dest: dest, stageAt: stageAt, battle: battle, freeze: false };
  }

  return { sevenScript: sevenScript, zenchoScript: zenchoScript };
});

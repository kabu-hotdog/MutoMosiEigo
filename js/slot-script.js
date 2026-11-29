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

  // ボーナスタイム（7 を集めきった後の残りゲーム）の 1G の 7 の個数: 0〜3 を 20/40/30/10（平均 1.3 個）
  // 起きるのはまれ（早期の継続だけ）だが、起きたらたくさん上乗せされるように多めに出す
  function bonusSevens(rng) {
    var r = rng() * 100;
    return r < 20 ? 0 : r < 60 ? 1 : r < 90 ? 2 : 3;
  }
  // 継続の台本を 10G 分にする（reach = 7 個そろうゲーム目。その後はボーナスタイムの 7）
  function withBonus(g, rng) {
    var reach = g.length;
    while (g.length < 10) g.push(bonusSevens(rng));
    return { script: g, reach: reach };
  }

  // 継続チャレンジ（10G で 7 を 7 個集める）の台本。
  // win=true: 継続。早期22／逆転25／終盤53。台本は 10G 分で、reach ゲーム目で初めて 7 個以上になる。
  //   reach より後はボーナスタイム（集めた 7 が 7 個を超えた分は AT のゲーム数に上乗せ）。逆転・終盤は reach = 10。
  // win=false: 終了。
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
    kind = opts.forceReversal ? 'reversal' : r < 22 ? 'early' : r < 47 ? 'reversal' : 'late';
    if (kind === 'reversal') {
      g = spread(9, 4, rng);
      g.push(3);
      return { script: g, reversal: true, reach: 10 };
    }
    if (kind === 'late') {
      s = ri(rng, 5, 6);
      g = spread(9, s, rng);
      g.push(7 - s);
      return { script: g, reversal: false, reach: 10 };
    }
    // 早期: 3〜9G 目で 7 に届く。その後はボーナスタイム
    g = []; sum = 0;
    var reach = ri(rng, 3, 9), i;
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
    var wb = withBonus(g, rng);
    return { script: wb.script, reversal: false, reach: wb.reach };
  }

  // バトルの長さ（3〜20G）の重み。中央値は約 10G（長いバトルもそこそこ出る）
  var BATTLE_LEN = [[3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 8], [9, 8], [10, 8], [11, 7], [12, 6], [13, 5], [14, 5],
                    [15, 4], [16, 3], [17, 3], [18, 2], [19, 2], [20, 2]];
  // バトルの長さを 1 回の rng で引く（min 以上の行だけ。昇格バトルは 5〜）
  function battleLength(rng, min) {
    var rows = BATTLE_LEN.filter(function (x) { return x[0] >= (min || 3); }), t = 0, i;
    for (i = 0; i < rows.length; i++) t += rows[i][1];
    var r = rng() * t;
    for (i = 0; i < rows.length; i++) { if (r < rows[i][1]) return rows[i][0]; r -= rows[i][1]; }
    return rows[rows.length - 1][0];
  }

  // 前兆の台本。dest = 'at' | 'cz' | 'fake'
  // バトルのある前兆は、バトルの長さ battleLen（3〜20G）＋前置き 3〜16G（合計 8G 以上・平均はバトルなしの前兆と同じ約 20G）。バトルのない前兆は 8〜32G。
  // 前兆ステージ（stageAt）はバトルが始まるまでに入る（stageAt >= battleLen - 1）
  function zenchoScript(dest, rng) {
    var p = dest === 'at' ? 0.7 : dest === 'cz' ? 0.5 : 0.35;
    var battle = rng() < p, battleLen = 0, total;
    if (battle) { battleLen = battleLength(rng, 3); total = Math.max(8, battleLen + ri(rng, 3, 16)); }
    else total = ri(rng, 8, 32);
    var stageAt = Math.round(total * 0.4) + ri(rng, -2, 2);
    if ((dest === 'at' || dest === 'cz') && rng() < 0.4) stageAt = Math.round(total * 0.7);
    if (battle && stageAt < battleLen - 1) stageAt = battleLen - 1;
    if (stageAt < 1) stageAt = 1;
    if (stageAt > total) stageAt = total;
    var z = { left: total, total: total, dest: dest, stageAt: stageAt, battle: battle, freeze: false };
    if (battle) z.battleLen = battleLen;
    return z;
  }

  return { sevenScript: sevenScript, zenchoScript: zenchoScript, battleLength: battleLength, BATTLE_LEN: BATTLE_LEN };
});
